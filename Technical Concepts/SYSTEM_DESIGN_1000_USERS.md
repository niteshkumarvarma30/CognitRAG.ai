# Cognitrag — System Design & Scaling Guide (Up to 1,000+ Users)

This document captures the full production system design, concurrency model, Voice AI streaming architecture, Phase 2 scaling modules, and Google Cloud Platform (GCP) credit strategy for **Cognitrag**.

---

## 1. Load Profile at 1,000 Users

- **Assumed mix:** ~700 Solo users (\$4/mo) + ~300 Team seats (~30–50 Team workspaces, \$19/mo for 10 seats).
- **Peak concurrent active users:** 5–10% → **`50–100` concurrent users** (`~5–15` queries/sec peak).
- **Data volume:** ~50–200 docs/workspace → **`~100K–300K` chunks** total in Supabase `pgvector` + Neo4j AuraDB.

---

## 2. Target Architecture

```mermaid
flowchart LR
    U1["Solo Users"] --> LB["Cloud Run Built-in<br/>Load Balancer (HTTPS + WS)"]
    U2["Team Members"] --> LB
    U3["Team Admins"] --> LB
    LB --> API["Cloud Run: API Service<br/>(Stateless, min=1, max=10,<br/>concurrency=40-80, Session Affinity)"]
    API --> Auth["Clerk JWT Verify<br/>(Cached Public JWKS)"]
    API --> RL["Sliding-Window Rate Limiter<br/>(30/m user, 120/m team)"]
    API --> Cache["Tenant-Isolated TTL Cache<br/>(Cache-Aside, ~15ms hits)"]
    API --> Voice["Deepgram Nova-3 WS STT<br/>+ Vertex gemini-2.5-flash<br/>+ Groq Fallback + Cartesia TTS"]
    API --> SB["Supabase Postgres<br/>(pgvector HNSW + BM25 + RLS)"]
    API --> Neo["Neo4j AuraDB<br/>(Tenant-Scoped Graph)"]
    API --> Q["Cloud Pub/Sub<br/>(Async Ingestion Queue)"]
    Q --> Worker["Cloud Run: Ingestion Worker<br/>(0→10 auto-scale, Retry + Backoff)"]
    Worker --> Hash["SHA-256 content_hash<br/>(Delta Sync — Skip Unchanged)"]
    Hash --> SB
    Hash --> Neo
    Worker --> Inv["Invalidate Tenant Cache"]
```

---

## 3. Core System Design Concepts Used

### A. Load Balancing & Auto-Scaling (Multiple Users at Once)
- **Cloud Run built-in Load Balancer (HTTPS + WebSockets):** No manual NGINX/HAProxy required.
- **`min_instances=1`:** Eliminates cold starts so Voice WebSockets connect immediately.
- **`max_instances=10`, `concurrency=40–80`:** Handles **400–800 concurrent users** cleanly.
- **Session Affinity = ON:** Keeps each user's live WebSocket pinned to the same container while speaking.
- **Region recommendation:** Deploy near Indian/Hinglish users (`asia-south1` Mumbai) to cut network RTT by `~150–250 ms` per hop compared to `us-central1`.

### B. Asynchronous Ingestion Queue (Multiple Simultaneous File Uploads/Syncs)
- Heavy Slack/GitHub/Jira/Notion syncs **never** run inside the live Voice API container.
- API validates Clerk JWT → pushes job to queue → returns **`202 Accepted` + `job_id`** in `<50 ms`.
- **Implementation:** `src/scaling/ingestion_queue.py`
  - **Local dev:** Bounded thread pool (`max_workers=2`), exponential backoff retries (`1.5s`, `3.0s`), live job status via `GET /api/v1/ingestion/jobs/{job_id}`.
  - **Production:** Set `QUEUE_BACKEND=pubsub` + `PUBSUB_TOPIC` to publish directly to **Google Cloud Pub/Sub** consumed by a separate **Cloud Run Worker** (scales `0 → 10` on demand, back to `0` when idle).
- **Concepts:** *Producer–Consumer Queue*, *Non-blocking Async Processing*, *Exponential Backoff*, *Idempotent Jobs*, *Bulkhead Isolation*.

### C. Incremental Delta Sync (SHA-256 Content Hashing)
- **Implementation:** `src/scaling/content_hash.py`
- Computes `SHA-256(normalized_text)` per `(tenant_id, source_path)`.
- **Unchanged hash:** skips embedding & Neo4j writes (**cuts cost & sync time by 80–95%**).
- **Changed hash:** re-embeds only that doc and triggers tenant cache invalidation.
- **Concepts:** *Content-Addressable Hashing*, *Delta Sync*, *Cache Invalidation on Write*.

### D. Tenant-Isolated TTL Query Cache (Cache-Aside Pattern)
- **Implementation:** `src/scaling/cache_and_limits.py`
- Composite key: `(tenant_id, sha256(sorted(user_permissions)), normalized_query)`.
- **Zero cross-tenant or private-channel leak:** Team Member (`public`) and Team Admin (`public, admin`) never share cache entries.
- **TTL:** `900s` (15 minutes).
- **No negative caching:** Answers like *"Could not find"* are **never** cached so newly synced data appears immediately.
- **Concepts:** *Cache-Aside (Lazy Loading)*, *Composite Isolation Keys*, *TTL Expiry*, *Write-Through Invalidation*.

### E. Sliding-Window Rate Limiting (Noisy-Neighbor Protection)
- **Implementation:** `src/scaling/cache_and_limits.py`
- Enforced on `POST /api/v1/voice/query`:
  - **Per User:** `30` requests / minute
  - **Per Workspace (Tenant):** `120` requests / minute
- Returns clean `HTTP 429` if exceeded so one busy user/team can never exhaust shared LLM/voice quotas.

### F. Option B LLM Routing (High Quota + Zero Silence)
- **Implementation:** `src/retrieval/voice_fast_path.py`
- **Primary:** **Vertex AI `gemini-2.5-flash`** (`1M+ TPM`, streaming, billed to **GCP credits**).
- **Automatic Fallback Chain:** **Groq** (`qwen/qwen3.8-27b` → `openai/gpt-oss-120b` → `openai/gpt-oss-20b`).

### G. Real-Time Streaming Voice Pipeline (Saanjh-Inspired)
- **STT:** Live **Deepgram Nova-3 WebSocket** (`WS /api/v1/voice/stt/ws`), `16kHz linear16 PCM`, `language=multi`, `endpointing=250ms`, `utterance_end_ms=1000` (`~31 ms` finalize avg, **zero hardcoded tenant keywords**).
- **Barge-In:** Interrupts playback immediately (`stopPlayback()`) when user starts speaking over the reply.
- **TTS:** **Cartesia Sonic-3** triggered on SSE **`first_sentence`** event with persistent HTTP keep-alive (`~312–969 ms`).
- **Concurrency:** Each WebSocket runs in non-blocking `asyncio` I/O — dozens of open sockets share a single container comfortably.

### H. Security & Authentication
- **Real Clerk JWT Verification:** `src/auth/clerk.py` derives the public JWKS URL dynamically from the token's issuer (`/.well-known/jwks.json`).
- **Chrome Extension Bridge:** `/extension-auth` handles Password, Google, and GitHub sign-in via Clerk; bare email-only login is disabled (`401` / `410`).
- **Zero-Leak RBAC:** Server resolves `tenant_id` and `permissions` (`public` vs `public + admin`). Private Slack channels (`#exec-private`) are strictly blocked for `Team Member` (**5/5 verified**).
- **Privacy-Safe History:** Team Admins see **only metadata** (signup, last login, conversation dates/counts) for team members in Web UI — never their chat content.

---

## 4. Google Cloud Project & Credits (`neon-rampart-475915-m4`)

- **Credit Program:** **`2024 GFS Cloud Program - Start`** (`98%` remaining, active billing).
- **Verified Live Vertex AI Models (`us-central1`):**
  - `gemini-2.5-flash` (LLM, Primary) — ✅ OK
  - `text-embedding-004` (`768-dim`) — ✅ OK
  - `text-embedding-005` (`768-dim`) — ✅ OK
- **Key Enabled GCP Services Used:**
  - `run.googleapis.com` — Cloud Run API + Ingestion Worker
  - `pubsub.googleapis.com` — Async Ingestion Queue
  - `aiplatform.googleapis.com` — Vertex AI (`gemini-2.5-flash`, `text-embedding-004`/`005`)
  - `storage.googleapis.com` — Raw docs, extension `.zip`, launch video
  - `texttospeech.googleapis.com` — 3rd fallback TTS
  - `modelarmor.googleapis.com` — Prompt-injection & PII/secret protection
  - `bigquery.googleapis.com` — Long-term founder analytics & billing trends
  - `cloudtrace` / `logging` / `monitoring` — Distributed latency tracing & alerts

---

## 5. Multi-Instance Production Checklist (Before Deploying to Cloud Run)

1. Move local JSON files to **Supabase Postgres tables** (`conversation_sessions.json`, `access_requests.json`, `extension_members.json`, `latency_metrics.json`, `content_hashes.json`, `site_visits.json`).
2. Add Postgres indexes: **`HNSW`** on `document_chunks.embedding`, **`GIN`** on full-text search, composite index on `(tenant_id, permissions)`.
3. *(Optional)* Swap in-memory `query_cache` + `rate_limiter` to **Upstash Redis** for cross-container sharing.
4. Set `ENV=production`, `QUEUE_BACKEND=pubsub`, and `PUBSUB_TOPIC=...` on Cloud Run.
5. Update `env.cloudrun.yaml` with current `NEO4J_URI` and production endpoints.
6. Set `min_instances=1`, `concurrency=40–80`, and **Session Affinity = ON** for the API service.
