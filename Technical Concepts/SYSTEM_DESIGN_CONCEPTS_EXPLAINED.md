# Cognitrag — System Design Concepts Explained (Plain English)

A concise cheat sheet explaining **Pub/Sub** and every production system design concept actually used in **Cognitrag**, with exact codebase examples.

---

## 1. What is Pub/Sub (Publish / Subscribe)?

Think of **Pub/Sub** like a **post office / order ticket counter** between your API and your background workers:

- **Publisher (your API):** When a user clicks **Sync Slack / Jira / Notion / GitHub**, the API drops a small ticket (`{"tenant_id": "...", "source": "slack"}`) onto a **Topic** and immediately replies **`202 Accepted` in ~30 ms**.
- **Topic (the mailbox):** Google **Cloud Pub/Sub** safely holds messages even if 100 users click Sync at the exact same second or a worker restarts.
- **Subscriber (your Ingestion Worker):** A separate Cloud Run worker picks up each ticket, processes it in the background, and **acknowledges (`ACK`)** it when done. If a worker crashes halfway, Pub/Sub **automatically redelivers** the ticket.

**Why it matters:** Live **Voice AI** users never slow down or time out just because someone else is syncing a large Notion workspace or 300-page document.

---

## 2. Every System Design Concept Used in Cognitrag

| Concept | Plain-English Meaning | Where It Lives in Cognitrag |
|---|---|---|
| **Load Balancer** | Traffic police that spreads incoming users evenly across multiple servers. | **Cloud Run built-in HTTPS + WebSocket Load Balancer** (`min=1`, `max=10` containers). |
| **Horizontal Auto-Scaling** | Instead of buying one giant server, add/remove identical small servers automatically based on traffic. | Cloud Run scales `1 → 10` API containers during peak traffic, and `0 → 10` Workers when sync jobs pile up. |
| **Stateless API** | No user data is trapped on a single server's local memory/disk, so *any* server can handle *any* request. | Moving local `.json` files → **Supabase Postgres** lets every Cloud Run instance share the exact same state. |
| **Session Affinity** | Keeps a user pinned to the same server while a live call is open. | Keeps `WS /api/v1/voice/stt/ws` connected cleanly while speaking. |
| **Bulkhead Isolation** | Putting heavy jobs in a separate compartment so one crash or spike doesn't sink the whole app. | **API Service** (fast Voice/Text) is separated from **Ingestion Worker** (heavy file parsing & embedding). |
| **Producer–Consumer Queue** | One component creates jobs fast (Producer); another processes them steadily (Consumer). | `src/scaling/ingestion_queue.py` (local thread pool in dev, **Cloud Pub/Sub** in prod). |
| **Exponential Backoff & Retry** | When an external API fails (`429`/timeout), wait `1.5s`, then `3s`, then `6s` instead of hammering it. | Built into `_run_with_retry()` inside `ingestion_queue.py` so syncs recover automatically. |
| **Idempotency** | Running the same job twice produces the same clean result (no duplicate chunks or corrupted data). | Safe retries when Pub/Sub redelivers a message. |
| **Content-Addressable Hashing (Delta Sync)** | Fingerprint every document with **`SHA-256`**. Same fingerprint = unchanged = **skip**. | `src/scaling/content_hash.py` — cuts embedding cost & sync time by **80–95%**. |
| **Cache-Aside (Lazy Loading)** | Check cache first → **HIT** returns in `~15 ms`. **MISS** searches DB/LLM, then writes the answer back to cache. | `src/scaling/cache_and_limits.py` (`query_cache`). Never caches *"could not find"* answers. |
| **TTL (Time-To-Live)** | Auto-expiry timer on cached data so stale answers don't live forever. | `ttl_seconds=900` (15 min) on `TenantQueryCache`. |
| **Cache Invalidation** | Clearing stale cached answers immediately when source data changes. | `query_cache.invalidate_tenant(tenant_id)` runs automatically after every sync completes. |
| **Sliding-Window Rate Limiting** | Counts each user's requests in the last 60 seconds and blocks bursts past the limit (`HTTP 429`). | `SlidingWindowRateLimiter` (`30/min` per user, `120/min` per workspace) — prevents **noisy neighbors**. |
| **Multi-Tenancy & RBAC Isolation** | Every row, vector, graph node, and cache key is locked by `tenant_id` + `permissions`. | Supabase `tenant_id` + `permissions`, Neo4j `tenantId`, Cache key `(tenant_id, perms_hash, query)`. |
| **Fail-Closed Security** | If auth is missing, expired, or unsure, **deny access** by default (`401` / `[]`). | Clerk JWT verification on `/api/v1/extension/check-access` and `ENV=production` ACL resolver. |
| **Primary / Fallback Resilience** | If the main AI provider fails or hits a limit, automatically switch to a backup with zero downtime. | **Vertex `gemini-2.5-flash` primary → Groq fallback chain** (`qwen3.8-27b` → `gpt-oss-120b` → `gpt-oss-20b`), plus **Deepgram → Sarvam STT** and **Cartesia → Sarvam TTS**. |
| **Streaming / Event-Driven I/O** | Send partial data the instant it's ready instead of waiting for the entire file to finish. | **Deepgram live WS STT** (`~31 ms`), **SSE token streaming** (`POST /api/v1/voice/query`), **first-sentence TTS**. |
| **Barge-In (Duplex Audio)** | Detecting user speech while the AI is talking and immediately stopping playback. | Implemented in `chrome-extension/sidepanel.js` (`stopPlayback()` on live mic peak). |
| **Observability / Profiling** | Measuring every stage (`VAD → STT → Translate → Retrieve → LLM → TTS`) so you fix real bottlenecks, not guesses. | `latency_metrics.json` + **Founder Testing & Latency Lab** (and **Cloud Trace / Monitoring** in prod). |
