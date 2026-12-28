# Cognitrag

**Speak in English or Hinglish. Search Slack, GitHub, Jira, and Notion simultaneously — with clickable citation proof and zero-leak role access.**

- **Website:** [https://cognitrag.com](https://cognitrag.com)
- **Plans:** **Solo (\$4/mo)** &bull; **Teams (\$19/mo, 10 Seats)**
- **Extension:** Chrome Side Panel (Manifest V3) — downloadable directly from the web app

---

## Core Architecture

```mermaid
flowchart LR
    Ext["Chrome Extension<br/>(Voice WS / Text SSE)"] --> API["FastAPI Backend<br/>(Cloud Run)"]
    Web["Next.js Web App<br/>(cognitrag.com)"] --> API
    API --> Clerk["Clerk Auth<br/>(JWT / Public JWKS)"]
    API --> Scale["Phase 2 Scaling<br/>(TTL Cache + Rate Limiter + Queue)"]
    API --> Voice["Deepgram Nova-3 WS STT<br/>+ Cartesia Sonic-3 TTS<br/>(Sarvam AI Fallback)"]
    API --> LLM["Vertex AI gemini-2.5-flash<br/>(Primary) → Groq Fallback"]
    API --> SB["Supabase Postgres<br/>(pgvector + BM25 + Stateless Tables)"]
    API --> Neo["Neo4j AuraDB<br/>(Tenant-Scoped Graph)"]
```

---

## Product Workflows

### 1. Solo Workflow (\$4/mo)
1. Sign up on **`cognitrag.com/sign-up?plan=solo`** (Clerk: Google, GitHub, or Email + Password).
2. Complete the **one-time Workspace Name** modal (saved permanently — OAuth/ingestion never overwrites it).
3. Connect **Slack, GitHub, Jira, and Notion** via OAuth and select data to ingest.
4. Download & install the **Cognitrag Chrome Extension** (`.zip` button in header / Settings).
5. Click **Login / Sign Up → Solo → Continue with Clerk** (verified via `/extension-auth` JWT bridge).
6. Ask questions by **Voice** (hands-free Hinglish/English with live Deepgram WS + barge-in) or **Text**.
7. View full **date-grouped Chat History** in **both** the Extension (`History`) and Web UI (`/history`).

### 2. Teams Workflow (\$19/mo, 10 Seats)
- **Only the Team Admin** needs to OAuth Slack, GitHub, Jira, and Notion **once**.
- **Team Members do NOT need OAuth connections** to search inside Cognitrag.
1. **Team Admin** signs up at **`cognitrag.com/sign-up?plan=teams`**, names the workspace once, connects & ingests the 4 apps (public channels tagged `public`, private channels tagged `admin`).
2. **Team Admin** grants member emails in **`/team-access`** as **`Team Member`** (shared/public only) or **`Admin / Exec`** (public + private channels).
3. **Team Member** opens Chrome Extension → **Teams → Team Member → Sign Up / Log In with Clerk**.
   - Pre-granted emails unlock immediately and display the **Team Admin's Workspace Name**.
   - Unapproved emails see a **Request Access** box; Admin clicks **Approve Member / Approve Admin** in `/team-access`.
4. **Privacy-Safe History:** Team Admins see **only their own** Q&A inside the Extension, and in Web UI (`/history`) see **My History** + **Team Member Activity** (signup, last login, conversation dates/counts **only** — never member chat content).

### 3. Founder Console (`niteshkumarvarma5722@gmail.com`)
- **Solo Users (`/founder/solo`):** Registered solo accounts, connected apps, ingestion status, queries, estimated tokens, website visits, and extension downloads.
- **Team Admins (`/founder/teams`):** Every Team Admin workspace, members, extension usage, and Admin/Members/Combined token split.
- **Testing & Latency Lab (`/founder/testing`):** Live **STT / RAG TTFT / TTFS / TTS** timings, test workspace health, and **Phase 2 Scaling Health** (`LLM Primary`, `Query Cache Hit Rate`, `Rate Limiter`, `Async Queue`, `Delta Hash Sync`).

---

## Voice AI & RAG Stack

- **Live Streaming STT:** Deepgram Nova-3 WebSocket (`WS /api/v1/voice/stt/ws`, `language=multi`, `endpointing=250ms`, zero hardcoded tenant keywords; REST + Sarvam AI fallback).
- **Hybrid Retrieval:** Exact ID match + BM25 (`keyword_search`) + Neo4j Graph + `pgvector` fused via **Reciprocal Rank Fusion (RRF)** (`src/retrieval/voice_fast_path.py`).
- **LLM Routing (Option B):** **Vertex AI `gemini-2.5-flash`** primary (1M+ TPM on GCP credits) → **Groq** fallback chain (`qwen/qwen3.8-27b` → `openai/gpt-oss-120b` → `openai/gpt-oss-20b`).
- **TTS & Barge-In:** Cartesia Sonic-3 triggered on SSE **`first_sentence`** with HTTP keep-alive + client-side **barge-in** (`stopPlayback()`).

---

## Phase 2 Scaling (`src/scaling/` & `migrations/`)

- **`cache_and_limits.py`:** Tenant-isolated TTL Query Cache (`(tenant_id, perms_hash, normalized_query)`, no negative caching, auto-invalidated on sync) + Sliding-Window Rate Limiter (`30/m` user, `120/m` team).
- **`content_hash.py`:** SHA-256 incremental delta sync (skips unchanged documents).
- **`ingestion_queue.py`:** Bounded async worker queue with exponential backoff retries + pluggable **Google Cloud Pub/Sub** backend (`QUEUE_BACKEND=pubsub`).
- **`state_store.py`:** Supabase Postgres primary persistence for all stateless tables (`migrations/phase2_stateless_tables.sql`).

---

## Repository Structure

```text
├── src/
│   ├── api/            # FastAPI routes (voice, OAuth, ingestion, workspace, founder)
│   ├── auth/           # Clerk JWT verification (public JWKS)
│   ├── billing/        # Razorpay billing integration
│   ├── connectors/     # Slack, GitHub, Jira, Notion connectors
│   ├── database/       # Supabase Postgres & Neo4j AuraDB clients
│   ├── ingestion/      # Parsing, language detection, pipeline, cross-linking
│   ├── retrieval/      # Hybrid RRF retrieval & Voice fast-path
│   ├── scaling/        # Phase 2 cache, rate limiter, content hash, queue, state store
│   ├── security/       # Fail-closed server-side ACL resolver
│   └── voice/          # Deepgram STT & Cartesia/Sarvam TTS
├── frontend/app/       # Next.js 16 web app (cognitrag.com)
├── chrome-extension/   # Manifest V3 Side Panel extension + Clerk bridge
├── migrations/         # Supabase SQL migrations (phase2_stateless_tables.sql)
├── Technical Concepts/ # System design, scaling, data access, Git & CI/CD docs
└── .github/workflows/  # ci-cd.yml (CI on push, manual Cloud Run CD)
```

---

## Local Development

```powershell
# 1. Backend (http://127.0.0.1:8000)
& ".\.venv\Scripts\python.exe" -m uvicorn src.main:app --host 127.0.0.1 --port 8000

# 2. Frontend (http://localhost:5173)
npm --prefix "frontend/app" run dev
```

*(Local development reads `.env` and `frontend/app/.env.local`; production Cloud Run reads its own isolated env vars. Never commit secrets.)*

---

## Documentation

See [Technical Concepts/INDEX.md](Technical%20Concepts/INDEX.md) for:
- [SYSTEM_DESIGN_1000_USERS.md](Technical%20Concepts/SYSTEM_DESIGN_1000_USERS.md)
- [SYSTEM_DESIGN_CONCEPTS_EXPLAINED.md](Technical%20Concepts/SYSTEM_DESIGN_CONCEPTS_EXPLAINED.md)
- [DATA_ACCESS_MODEL.md](Technical%20Concepts/DATA_ACCESS_MODEL.md)
- [GIT_AND_DEPLOYMENT_GUIDE.md](Technical%20Concepts/GIT_AND_DEPLOYMENT_GUIDE.md)
