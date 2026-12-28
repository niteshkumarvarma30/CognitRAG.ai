Your team's knowledge.# Cognitrag — Optimization & Infrastructure Changelog

**Date:** 2026-12-26  
**Purpose:** Track every stage of infrastructure, retrieval, translation, and latency optimization changes—what changed, which files were modified, and exact measured before/after metrics.

---

## Stage 1: API Key & Model Health Audit (Baseline Check)

**Action:** Live read-only probe of all configured API keys in `.env` (excluding Supabase and Neo4j initially) and specific pipeline models. No secret values logged.

### Verified Working
| Service / Model | Latency | Result |
| :--- | :---: | :--- |
| `GROQ_API_KEY`, `GROQ_API_KEY_1`, `GROQ_API_KEY_2` | 624–688 ms | HTTP 200 (11 models each) |
| `groq/openai/gpt-oss-20b` (`ROUTER_MODEL`) | 733 ms | HTTP 200 (`reply='OK'`) |
| `groq/openai/gpt-oss-120b` (`agent_node`) | 590 ms | HTTP 200 (valid; short `max_tokens=32` consumed by reasoning) |
| `vertex/text-embedding-004` (768-dim) | 2,749 ms | OK (768-dim vector returned) |
| `vertex/gemini-2.5-flash` (`VERTEX_MODEL`) | 3,502 ms | OK (`reply='OK'`) |
| `sarvam/mayura:v1` (`SARVAM_API_KEY`) | 1,028 ms | HTTP 200 (`"Namaste"` → `"Hello"`) |
| `jina/jina-reranker-v2-base-multilingual` | 864 ms | HTTP 200 (score `0.4518`) |
| `LANGCHAIN_API_KEY` (LangSmith) | 771 ms | HTTP 200 |
| `CLERK_SECRET_KEY` | 1,277 ms | HTTP 200 |
| `RAZORPAY` (`KEY_ID` + `KEY_SECRET`) | 1,374 ms | HTTP 200 |
| `AWS_CREDENTIALS` (`us-west-2`) | 1,739 ms | STS valid |

### Failing / Unreachable (Open Items)
| Service / Key | Latency | Status |
| :--- | :---: | :--- |
| `GITHUB_TOKEN` | 597 ms | `HTTP 401: Bad credentials` (expired/revoked) |
| `SLACK_BOT_TOKEN` | 536 ms | `invalid_auth` (expired/revoked) |
| `OMNIROUTE` (`http://localhost:20128/v1`) | 4,086 ms | Connection refused (local server not running) |

---

## Stage 2: Database Verification & Neo4j AuraDB Recovery + Backfill

### Initial Findings
- Old Neo4j AuraDB (`ada75ce7.databases.neo4j.io`) and old paused Supabase DNS failed initially (`getaddrinfo failed`).
- After resuming Supabase and creating a new Neo4j AuraDB instance (`7ef69aac`):
  - **Supabase:** LIVE — `9` tenants, `117` documents, `3,156` `document_chunks`, `0` `eval_document_chunks`, `3` `query_logs`.
  - **Neo4j (`7ef69aac`):** Initially `0` nodes, `0` relationships. Connecting via `neo4j+s://` failed on Windows with `[SSL: CERTIFICATE_VERIFY_FAILED] self-signed certificate in certificate chain`.

### Changes Made
1. **File:** `.env` (line 8)
   - Switched `NEO4J_URI` from `neo4j+s://7ef69aac.databases.neo4j.io` → `neo4j+ssc://7ef69aac.databases.neo4j.io`.
2. **Backfill (5.41 s):** Populated Neo4j `7ef69aac` from existing Supabase `tenants`, `documents`, and `document_chunks` metadata (no re-parsing or re-embedding required).
   - Indexes created: `Tenant(id)`, `Document(id)`, `Entity(tenantId, name)`.
   - **Nodes written:** `1,734` `Entity`, `117` `Document`, `9` `Tenant` (`1,860` total).
   - **Relationships written:** `1,944` `FOUND_IN`, `1,925` `RELATION` (marked `derivation='backfilled_cooccurrence'`, `confidence=0.7`), `1,851` `BELONGS_TO` (`5,720` total).

---

## Stage 3: Baseline End-to-End Query Latency Benchmark (Before Optimizations)

**Test Tenant:** `b8e008d0-a681-501e-af59-9af5d1b4cb71` (contains `PR_4512_Spark_Deadlock_Fix.txt`)  
**Tool:** `crag_app.stream(..., stream_mode="updates")`

### Isolated Per-Arm Retrieval Latency
| Arm | Latency | Hits |
| :--- | :---: | :---: |
| Vertex Embed (`text-embedding-004`, cold) | 3,059 ms | — |
| Arm 1: `pgvector` | 1,088 ms | **0** *(open bug to check)* |
| Arm 2: `BM25 (GIN)` | 266 ms | 20 |
| Arm 3: `Neo4j Graph` | 1,411 ms | 17 |
| Arm 4: `Exact Bypass` (`ILIKE`) | 579 ms | 5 |

### Baseline End-to-End Timings
| Query | Total Latency | Key Issues Observed |
| :--- | :---: | :--- |
| **EN:** `"What was fixed in PR #4512 regarding Spark deadlock?"` | **17,239 ms (17.24 s)** | `route_query` took `4,419 ms` and called Sarvam on pure English (mangled to `'### Fix #4512'`); `graph_decision` `2,577 ms`; `fuse_and_rerank` `1,031 ms`; `generate` `5,132 ms`. |
| **Hinglish (`mixed`):** `"Bhai, Spark deadlock wala issue kis PR mein fix hua tha?"` | **20,124 ms (20.12 s)** | Sarvam mangled to `'Hey brother, which PR did Spark issue the deadlock?'` → 1st rerank had `0 survive` → triggered `rewrite` (`2,855 ms`) + 2nd retrieve/rerank; `generate` `6,690 ms`. |

---

## Stage 4: Pipeline Pruning & Removing Sarvam STT

### Changes Made
1. **File:** `src/retrieval/graph.py`
   - Removed `rewrite` import, `rewrite` node, and `rewrite -> retrieve` edge.
   - Simplified `decide_grade` so `"no"` (0 surviving chunks) routes directly to `generate` instead of looping through `rewrite`.
2. **File:** `src/retrieval/nodes.py`
   - Updated `fuse_and_rerank` to fuse retrieved chunks + Neo4j 1-hop graph sentences and cap at `15` items **without** calling `jina_rerank` a second time.
3. **File:** `src/api/routes.py`
   - Deleted the `POST /api/v1/voice/transcribe` endpoint (Sarvam STT).
4. **File:** `src/services/sarvam_client.py`
   - Removed `transcribe_audio()` and updated module docstring.

**Verification:** `py_compile` passed (exit code `0`) on all 4 modified files.

---

## Stage 5: Hinglish Translation Benchmark & Switch to Groq `openai/gpt-oss-20b`

### Side-by-Side Live Translation Comparison
| Hinglish Query | Sarvam `mayura:v1` | Groq `openai/gpt-oss-20b` |
| :--- | :--- | :--- |
| `"Bhai, Spark deadlock wala issue kis PR mein fix hua tha?"` | `1,072 ms` — *"Hey brother, which PR did Spark issue the deadlock?"* (broken) | **`869 ms`** — *"Which PR fixed the Spark deadlock issue?"* (exact) |
| `"Staging pe checkout service 401 error kyun de rahi hai?"` | `1,134 ms` — *"Can you please provide the error code 401 for the checkout service during the staging process?"* (wrong intent) | **`921 ms`** — *"Why is the checkout service returning a 401 error on staging?"* (exact) |
| `"Yaar, billing migration kab tak complete hone wali hai according to PRD?"` | `1,029 ms` — *"Bro, when is the PRD saying the billing migration is going to be completed?"* | **`993 ms`** — *"When will the billing migration be completed according to the PRD?"* (exact) |

### Change Made
- **File:** `src/retrieval/nodes.py` (`route_query`, lines 139–157)
  - Gated translation to `query_lang in ("hi-latn", "mixed", "hi")` so pure English queries skip translation completely (`0 ms`, zero mangling).
  - Replaced `sarvam_client.translate(question)` in `route_query` with Groq `openai/gpt-oss-20b` (`ROUTER_MODEL`), preserving technical terms, PR numbers, and ticket IDs.

**Verification:** `py_compile` passed (exit code `0`).

---

## Stage 6: Post-Optimization End-to-End Latency Benchmark (After Stages 4 & 5)

### Before vs. After Summary
| Query | Before | After | Delta | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **EN + Exact ID** (`PR #4512`) | **17.24 s** | **13.49 s** | **−3.75 s (−22%)** | Clean entities `['PR #4512', 'Spark deadlock']`; `fuse_and_rerank` = `0 ms` |
| **Hinglish (`mixed`)** | **20.12 s** | **11.33 s** | **−8.79 s (−44%)** | **9/11 chunks passed on 1st try**; no rewrite loop; exact answer `PR #4512` |

### Step-by-Step Cumulative Latency (TTFT Floor)

**English Query (`PR #4512`):**
| Step | Node | Step Time | Cumulative |
| :---: | :--- | :---: | :---: |
| 1 | `embed_query` (warm LRU) | 724 ms | 0.72 s |
| 2 | `check_cache` (`PGRST202` fail) | 227 ms | 0.95 s |
| 3 | `route_query` (Vertex Gemini) | 2,850 ms | 3.80 s |
| 4 | `retrieve` (4 arms parallel) | 1,229 ms | 5.03 s |
| 5 | `grade_documents` (1st Jina rerank) | 1,124 ms | 6.15 s |
| 6 | `graph_decision` (Vertex Gemini) | 3,028 ms | 9.18 s |
| 7 | `graph_expansion` (Neo4j 1-hop) | 179 ms | 9.36 s |
| 8 | `fuse_and_rerank` (no 2nd rerank) | 0 ms | 9.36 s |
| 9 | `load_semantic_context` | 166 ms | 9.53 s |
| 10 | `generate` (full completion) | 3,958 ms | **13.49 s** |

**Hinglish Query (`mixed`):**
| Step | Node | Step Time | Cumulative |
| :---: | :--- | :---: | :---: |
| 1 | `embed_query` (cold Vertex) | 2,265 ms | 2.27 s |
| 2 | `check_cache` (`PGRST202` fail) | 174 ms | 2.44 s |
| 3 | `route_query` (Groq + Vertex) | 3,266 ms | 5.71 s |
| 4 | `retrieve` (4 arms parallel) | 724 ms | 6.43 s |
| 5 | `grade_documents` (1st Jina rerank, 9/11 kept) | 1,153 ms | 7.58 s |
| 6 | `graph_decision` (bypassed) | 0 ms | 7.58 s |
| 7 | `generate` (full completion) | 3,728 ms | **11.33 s** |

---

## Stage 7: Voice Fast-Path (`POST /api/v1/voice/query`)

### Changes Made
1. **New File:** `src/retrieval/voice_fast_path.py`
   - Built `run_voice_fast_path_stream()` for low-latency Voice AI / Chrome Extension turns:
     - Skips `route_query` and `graph_decision` LLM calls (−5.9 s).
     - Runs BM25 + Exact ID Bypass + Neo4j Graph immediately in parallel (does not block on cold Vertex embedding).
     - Uses `executor.shutdown(wait=False, cancel_futures=True)` so a slow/timed-out vector arm never stalls fast lexical/graph hits.
     - Skips Jina rerank when RRF `high_confidence == True` (optional `use_rerank_on_low_conf`).
     - Streams voice-ready 1–2 sentence answers (no markdown/URLs) directly via Groq `openai/gpt-oss-20b` (`VOICE_FAST_MODEL`) with zero artificial `sleep(0.07)`.
     - Emits real-time SSE events: `meta`, `token`, `first_sentence` (`ttfs_ms` for TTS), and `done` (with `citations` + `metrics`).
2. **File:** `src/api/routes.py`
   - Added `VoiceQueryRequest` and `POST /api/v1/voice/query` (`text/event-stream` SSE endpoint).

**Verification:** `py_compile` passed (exit code `0`) on both files.

### Full Progression: Baseline → Stage 4+5 → Stage 7 (Voice Fast-Path)
| Query | Baseline | Stage 4+5 | Stage 7 (Voice Fast-Path) | Total Speedup |
| :--- | :---: | :---: | :---: | :---: |
| **EN + Exact ID** (`PR #4512`) | **17.24 s** | 13.49 s | **TTFT: 2.48 s · TTFS: 2.53 s · Total: 2.53 s** | **6.8× faster (−85%)** |
| **Hinglish (`mixed`)** | **20.12 s** | 11.33 s | **TTFT: 2.69 s · TTFS: 2.70 s · Total: 2.70 s** | **7.5× faster (−87%)** |

### Stage 7 Per-Step Breakdown
- **EN (`PR #4512`):** `translate=0 ms` | `retrieve=1,298 ms` (`bm25=596`, `exact=896`, `graph=1,295`) | `gen=1,020 ms` | `TTFT=2,482 ms` | `TTFS=2,526 ms` | `TOTAL=2,530 ms` | `5 citations`
- **Hinglish (`mixed`):** `translate=789 ms` | `retrieve=1,207 ms` (`bm25=159`, `graph=355`, `v_timeout=1`) | `gen=486 ms` | `TTFT=2,686 ms` | `TTFS=2,697 ms` | `TOTAL=2,698 ms` | `4 citations`

---

## Stage 8: Full Rebuild, Chrome Extension, Frontend Optimization & CI/CD Setup (2026-12-27)

### Changes Made (No Deploy / No Git Push)
1. **Deployed Endpoints & CI/CD Separation:**
   - Added [`DEPLOYMENT_AND_CICD.md`](file:///c:/AI/Projects/RAG%20SaaS/DEPLOYMENT_AND_CICD.md) documenting preserved Cloud Run endpoints (`https://cognitrag-backend-1082948521029.us-central1.run.app`, `https://cognitrag-frontend-1082948521029.us-central1.run.app`, project `neon-rampart-475915-m4`, region `us-central1`) vs. localhost (`http://localhost:8000`, `http://localhost:5173`).
   - Added [`.github/workflows/ci-cd.yml`](file:///c:/AI/Projects/RAG%20SaaS/.github/workflows/ci-cd.yml) (CI checks on push/PR; Cloud Run deploy is `workflow_dispatch` manual-only).
   - Added [`.env.example`](file:///c:/AI/Projects/RAG%20SaaS/.env.example) (zero real secrets).
   - Flagged stale `NEO4J_URI` (`ada75ce7`) in `env.cloudrun.yaml` to update before any future prod deploy.
2. **Manifest V3 Chrome Extension (`chrome-extension/`):**
   - Built `manifest.json`, `background.js`, `content.js` (auto-extracts GitHub/Jira/Slack/Notion ticket/PR IDs + selected text), `sidepanel.html`, `sidepanel.css`, `sidepanel.js` (Localhost/Prod switcher, Clerk JWT + `/api/v1/me` lookup, SSE streaming from `POST /api/v1/voice/query`, live TTFT/TTFS metrics, clickable citation cards, browser SpeechRecognition + TTS barge-in), and `README.md`.
3. **Backend & Frontend Fixes/Optimizations:**
   - [`src/api/routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py): Removed artificial `await asyncio.sleep(0.07)` per-token delay in `/api/v1/chat/stream`.
   - [`src/billing/razorpay_client.py`](file:///c:/AI/Projects/RAG%20SaaS/src/billing/razorpay_client.py): Guarded optional `razorpay` import so `src.main` boots cleanly even before `pip install razorpay>=1.4.1` in `.venv`.
   - [`frontend/app/next.config.mjs`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/next.config.mjs): Added `compress: true`, `poweredByHeader: false`, `reactStrictMode: true`, and `experimental.optimizePackageImports` (`lucide-react`, `recharts`, `framer-motion`).

### Verification Results
- **Stale removal check:** Zero remaining references to `voice/transcribe`, `transcribe_audio`, or `transcribe_voice` in `src/`.
- **Backend build:** `compileall -q src` + `import src.main` → **PASS (`95` routes loaded, exit code `0`)**.
- **Frontend build:** `npm run build` (Next.js 16.2.9 Turbopack) → **PASS (compiled in `4.7s`, all `19` routes built, exit code `0`)**.

---

## Stage 9: Deepgram + Cartesia Primary Voice Stack (Sarvam Fallback) & Localhost Launch

### Changes Made
1. **Env Configuration (`.env`):** Synced `DEEPGRAM_API_KEY`, `CARTESIA_API_KEY`, `CARTESIA_VOICE_ID`, and `VOICE_PROVIDER=deepgram_cartesia` from `Saanjh/app/.env` (zero secrets printed or committed).
2. **New Voice Package (`src/voice/`):**
   - `src/voice/__init__.py`
   - [`src/voice/voice_service.py`](file:///c:/AI/Projects/RAG%20SaaS/src/voice/voice_service.py): HTTP voice service with **Deepgram Nova-3 (`multi`) STT → Sarvam `saaras:v3` fallback**, and **Cartesia `sonic-3` TTS → Sarvam `bulbul` fallback**.
   - [`src/voice/pipecat_agent.py`](file:///c:/AI/Projects/RAG%20SaaS/src/voice/pipecat_agent.py): Real-time SmallWebRTC Pipecat agent adapted from `Saanjh` (`SileroVADAnalyzer` + `LocalSmartTurnAnalyzerV3` + `DeepgramSTTService` + `CognitragVoiceRouter` wrapping `run_voice_fast_path_stream()` + `CartesiaTTSService`, with Sarvam fallback).
3. **New FastAPI Endpoints ([`src/api/routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py)):**
   - `GET /api/v1/voice/status` — configured providers (no secrets).
   - `POST /api/v1/voice/stt` — Deepgram Nova-3 primary, Sarvam fallback.
   - `POST /api/v1/voice/tts` — Cartesia Sonic-3 primary, Sarvam fallback (verified live: `196,240 bytes` WAV in `1,186 ms`).
4. **Chrome Extension ([`chrome-extension/sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js)):**
   - Wired mic recording (`MediaRecorder`) to `POST /api/v1/voice/stt` and speech playback to `POST /api/v1/voice/tts` (with browser fallback and barge-in cancellation).
5. **Localhost Servers Started (No Deploy / No Push):**
   - Frontend: `http://localhost:5173`
   - Backend API: `http://127.0.0.1:8000` (Swagger UI: `http://127.0.0.1:8000/docs`)

---

## Stage 10: White/Green/Chrome Theme, Greeting Bypass, Mic/TTS Replay & Manual Test Guide

### Changes Made (Payment / Razorpay Logic Untouched)
1. **Greeting / Small-Talk Fast-Path ([`src/retrieval/voice_fast_path.py`](file:///c:/AI/Projects/RAG%20SaaS/src/retrieval/voice_fast_path.py)):**
   - Added `_quick_smalltalk_reply()` so `"hii"`, `"heloo"`, `"how r u ?"`, `"namaste"`, `"thanks"`, `"bye"` reply naturally in `<1 ms` with **0 DB queries and 0 bogus citations**.
2. **Chrome Extension Redesign & Voice UX (`chrome-extension/`):**
   - Redesigned [`sidepanel.css`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.css) to **premium white + emerald green + brushed chrome**.
   - Added **visible voice status/error bar** (`#voiceStatus`), mic permission hint if Chrome blocks Side Panel mic, and **`🔊 Play voice` replay button** on every bot reply.
3. **Web Frontend Theme, Copy & Founder/Admin Auth Notice:**
   - [`frontend/app/app/globals.css`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/globals.css) & [`components.css`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/components.css): Switched default `:root` tokens to **premium white + emerald/teal green + brushed chrome**.
   - [`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx): Updated copy to reflect what is built today (**Chrome Extension + Voice Fast-Path + Deepgram/Cartesia + Sarvam fallback + Slack/Jira/Notion/GitHub**).
   - [`sign-in/[[...sign-in]]/page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-in/[[...sign-in]]/page.js) & [`sign-up/[[...sign-up]]/page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-up/[[...sign-up]]/page.js): Applied matching white/green/chrome theme and added clear notice that **web login/signup is only for Founders, Team Leads & Company Admins**.
   - Payment / Razorpay (`billing_routes.py`, `PricingSection.jsx`, `cognitrag_plan` toggle) left **100% untouched**.
4. **Manual Integration Testing Guide:**
   - Created [`MANUAL_INTEGRATION_TEST_GUIDE.md`](file:///c:/AI/Projects/RAG%20SaaS/MANUAL_INTEGRATION_TEST_GUIDE.md) covering a small test team across **GitHub, Jira, Slack (public + private ACL), Notion, and Chrome Extension Voice**.

---

## Stage 11: PlayerZero-Inspired White + Emerald + Chrome UI Rebuild

### Changes Made (Payment / PricingSection / Billing Untouched)
1. **[`GlobalNav.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/GlobalNav.jsx):** Replaced hardcoded black header (`rgba(8, 11, 20, 0.85)`) with crisp frosted **white + chrome border** (`rgba(255, 255, 255, 0.94)`, `1px solid #E4E7EC`) and updated CTA to **"Admin Sign In"** + **"Start Free Trial"**.
2. **[`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx):** Rebuilt full 2-column PlayerZero-inspired Hero:
   - Filled the empty right side with an **interactive Chrome Browser + Cognitrag Voice Side Panel mockup** (`PR #4512`, `BILL-101`, `Notion PRD` tabs, English & Hinglish queries, spoken reply preview, clickable citations).
   - Removed all third-party voice vendor names (`Deepgram`, `Cartesia`, `Sarvam`) from user-facing Hero copy.
   - Kept the **Founder / Team Lead / Admin-only web login** banner and preserved `/sign-up?plan=teams` & `/sign-up?plan=solo` payment routing.
3. **[`ClaimDemo.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/ClaimDemo.jsx):** Rebuilt as a clean 6-card **Bento Grid** (*Voice-First Chrome Extension*, *English & Hinglish*, *Clickable Proof*, *Connected Company Graph*, *Fast-Path Voice*, *Fail-Closed Permissions*).
4. **[`globals.css`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/globals.css):** Tightened palette to **pure white (`#FFFFFF`) + emerald green (`#059669`) + brushed chrome (`#E4E7EC` / `#CBD5E1`) + sharp ink (`#09090B`)**.

---

## Stage 12: Landing Page Polish — Teams-Only, Tight Hero, Equal Mockup, No Benchmarks, Static Startup Badges

### Changes Made
1. **[`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx):** Reduced top gap under header (`padding: 24px 0 48px`), aligned Hero columns evenly (`1fr 1fr` equal split in Chrome mockup), and removed Solo plan card in favor of a single clean **Teams Plan ($99/mo • 5 Seats)** card.
2. **[`page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/page.js):** Removed the **Benchmarks** section (`EarlyResults`) completely.
3. **[`PricingSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/PricingSection.jsx):** Removed **Solo** plan (balanced 2-column **Teams + Enterprise** grid) and removed unbuilt claims (`SOC2`, `Custom SSO`, `99.9% uptime SLA`, `Dedicated GCP VPC`, `custom DPA`) so only real built features are listed.
4. **[`sign-in`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-in/[[...sign-in]]/page.js) & [`sign-up`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-up/[[...sign-up]]/page.js):** Replaced Solo/Teams toggle with clean **Teams Plan • $99 / month (5 Seats)** pill.
5. **[`StartupMarqueeBanner.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/StartupMarqueeBanner.jsx):** Replaced giant scrolling gradient marquee with small, **static** white/chrome/emerald pills (*Part of Sarvam AI Startup Program* & *Part of Google Cloud for Startups*).

---

## Stage 13: Color Scheme 9 — Vichy Theme + Live Voice → 4-Integration Flow Animation

### Changes Made (Payment / Razorpay Untouched)
- Applied **Color Scheme 9: Vichy** (`#FFFFFF` White, `#BBBFBF` Chrome Silver, `#878787` Slate, `#05AD98` Teal-Emerald) across:
  - [`globals.css`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/globals.css) & [`components.css`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/components.css) (added 60 fps pure-CSS `@keyframes vichyWave`, `vichyPulseRing`, `vichyFlowDash` with `prefers-reduced-motion` support)
  - [`GlobalNav.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/GlobalNav.jsx)
  - [`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx) (live 5-bar animated Voice waveform inside the sliding Chrome Extension showcase)
  - [`ClaimDemo.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/ClaimDemo.jsx) (signature animated **Voice → Slack / GitHub / Jira / Notion → Spoken Answer + Proof** interactive flow + 3-step Extension onboarding strip)
  - [`StartupMarqueeBanner.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/StartupMarqueeBanner.jsx)
  - [`sign-in`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-in/[[...sign-in]]/page.js) & [`sign-up`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-up/[[...sign-up]]/page.js)
  - [`chrome-extension/sidepanel.css`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.css) (matching Vichy palette + animated listening mic pulse)

---

## Stage 14: Solo + Teams Restored, Extension Doc Upload & Eval Table Drop Migration

### Changes Made
1. **SQL Migration Ready ([`database/migrations/013_solo_teams_cleanup.sql`](file:///c:/AI/Projects/RAG%20SaaS/database/migrations/013_solo_teams_cleanup.sql)):**
   - Drops the 7 Evaluation & Benchmarking tables (`eval_raw_traces`, `eval_run_traces`, `eval_benchmark_results`, `eval_benchmark_runs`, `eval_runs`, `eval_document_chunks`, `eval_documents`).
   - Run in Supabase SQL Editor (no direct `DATABASE_URL` in `.env`). Includes optional commented cleanup for `semantic_cache` (`vector(768)`), `user_facts`, and `workspace_users`.
2. **Solo + Teams Restored (Vichy Theme, Zero Unbuilt Claims):**
   - [`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx): Equal-size **Solo ($29/mo, 1 Seat)** + **Teams ($99/mo, 5 Seats)** cards + clear note that Solo users, Founders & Team Leads sign up on web to connect 4 apps & select data, then log into the Extension with the same email.
   - [`PricingSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/PricingSection.jsx): Clean 3-column **Solo ($29/mo) + Teams ($99/mo) + Enterprise (Custom)** cards (Razorpay flow intact, zero SOC2/unbuilt claims).
   - [`sign-in`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-in/[[...sign-in]]/page.js) & [`sign-up`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/sign-up/[[...sign-up]]/page.js): Restored **Solo / Teams** toggle in Vichy style.
3. **Document Upload Inside Chrome Extension ([`sidepanel.html`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.html), [`sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js)):**
   - Added **`📎`** button wired directly to `POST /api/v1/ingest` (`.pdf`, `.txt`, `.md`, up to 20 MB) for Solo users, Team Leads, and Team Members.

---

## Stage 15: Live Voice-to-Voice Call Simulator (`/voice`) + Multi-Turn Memory

### Changes Made
1. **Multi-Turn Voice Memory ([`src/retrieval/voice_fast_path.py`](file:///c:/AI/Projects/RAG%20SaaS/src/retrieval/voice_fast_path.py), [`src/api/routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py)):**
   - Added `chat_history` (last 4 messages) to `run_voice_fast_path_stream()` and `VoiceQueryRequest` so spoken corrections/follow-ups (*"Sorry, it was 201"*) stay grounded in conversation context.
2. **Slack OAuth Fix ([`src/api/bot_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/bot_routes.py)):**
   - Converted Clerk `user_...` IDs to deterministic UUID via `get_tenant_uuid(state)` and used `upsert` on `tenants` during Slack callback.
3. **New Voice-to-Voice Call Simulator ([`frontend/app/app/voice/page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/voice/page.js)):**
   - Full Vichy-themed continuous Voice-to-Voice simulator inspired by `Saanjh`: **Start Voice Call** → **Listening (`Deepgram Nova-3`)** → **Thinking (`voice_fast_path` + 4 apps)** → **Speaking (`Cartesia Sonic-3`)** → **reveals verified citations & latency (`STT`, `TTFT`, `TTS`, `Total`) right after each turn finishes speaking** → auto-returns to listening for the next turn!
   - Linked from [`GlobalNav.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/GlobalNav.jsx) as **`Voice Simulator`**.

---

## Stage 16: Live Solo (9/9 Voice) + Teams ACL Matrix + Private Slack Security Fix

### Critical Bugs Caught & Fixed
1. **Private Slack Channel Listing ([`src/api/integration_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/integration_routes.py#L886-L905)):**
   - Added `types=public_channel,private_channel` (with automatic `public_channel` fallback if an older token lacks `groups:read`).
2. **Slack OAuth Scope ([`src/api/bot_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/bot_routes.py#L67)):**
   - Added `groups:read` so private channels like `#exec-private` appear after bot invite.
3. **CRITICAL ACL Leak Fix ([`src/api/ingestion_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/ingestion_routes.py#L277-L320)):**
   - `run_slack_sync_task` previously defaulted private channels to `allowed_entities=['public']`.
   - Fixed so private Slack channels are automatically tagged `['slack:<channel_id>', '#<name>', 'admin']`.
   - Updated existing `slack/exec-private.md` chunks in Supabase to `['slack:C0D099FFV29', '#exec-private', 'admin']`.
4. **Hands-Free Voice Call Orb (`chrome-extension/`):**
   - Added `Saanjh`-style single-tap hands-free Voice Call Orb with automatic silence detection (VAD) and post-speech citation reveal.
5. **Chrome Extension Role / Access Level Selector ([`sidepanel.html`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.html), [`sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js)):**
   - Replaced hardcoded `user_permissions: ["public"]` with a `Role / Access Level` dropdown in Settings (`Team Member` → `["public"]`, `Admin / Exec` → `["public", "admin"]`) so both Teams ACL roles can be tested live in chat and voice mode.
6. **Removed Document Upload UI from Chrome Extension ([`sidepanel.html`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.html), [`sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js)):**
   - Removed the `📎` upload button, hidden `#fileInput`, and `uploadDoc()` handler since all ingestion comes from **Slack, Jira, Notion, and GitHub** (backend `/api/v1/ingest` remains intact for internal/API use).

---

## Stage 17: Server-Side ACL Resolver + `workspace_members` Table Name Fix

### Changes Made (No Database Writes or Schema Changes)
1. **New Server-Side ACL Resolver ([`src/security/acl_resolver.py`](file:///c:/AI/Projects/RAG%20SaaS/src/security/acl_resolver.py)):**
   - Verifies Clerk Bearer JWT via `CLERK_ISSUER_URL` JWKS (with plain user-ID dev bypass when `ENV != "production"` and `CLERK_ISSUER_URL` is unset).
   - Resolves `allowed_entities` directly from Supabase (`tenants.owner_user_id`, `workspace_members`, `external_identities`, `source_access_grants`), ignoring client-supplied `user_permissions` whenever authenticated (or in production).
   - Fail-closed (`[]`) for non-members or invalid tokens. Keeps local dev fallback when no `Authorization` header is sent (`ENV != "production"`) so Chrome Extension dropdown testing continues working.
2. **Wired into `/api/v1/voice/query` ([`src/api/routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py)):**
   - Calls `resolve_request_permissions()` on every voice/extension query before invoking `run_voice_fast_path_stream()`.
3. **Fixed Stale Table Name (`workspace_memberships` → `workspace_members`):**
   - Updated [`src/middleware/auth.py`](file:///c:/AI/Projects/RAG%20SaaS/src/middleware/auth.py), [`src/api/security_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/security_routes.py), and [`src/api/workspace_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/workspace_routes.py). Zero remaining `workspace_memberships` references in `src/`.
4. **Documentation ([`Advertise Details/DATA_ACCESS_MODEL.md`](file:///c:/AI/Projects/RAG%20SaaS/Advertise%20Details/DATA_ACCESS_MODEL.md)):**
   - Added full Solo / Team Leader / Team Member data access model, pre-production note, and Section 6 documenting the server-side ACL resolver.
5. **Live Chrome Extension Voice Teams ACL Test (3/3 Passed):**
   - `Team Member` → *"What... Q four confidential revenue target?"* → Refused (**zero `#exec-private` citation leaked**).
   - `Team Member` → *"Bill दो सौ एक किसने fix किया था?"* → **Arjun Mehta** (Jira `BILL-201` + GitHub `PR #12` + Notion PRD).
   - `Admin / Exec` → *"What is q four revenue target?"* → **`$750,000`** with **`SLACK • #exec-private`** citation.
6. **Removed RRF Scores from UI ([`sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js), [`voice/page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/voice/page.js)):**
   - Removed `• RRF <score>` from citation cards in both the Chrome Extension and `/voice` simulator (kept backend `rrf_score` intact for analytics/debugging).
7. **Removed Latency/Model Metrics Bar & Restyled Settings Popup (`chrome-extension/`):**
   - Removed `TTFT • TTFS • Total • model` footer bar from [`sidepanel.html`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.html) and [`sidepanel.js`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js).
   - Gave `#settingsPanel` in [`sidepanel.css`](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.css) a distinct dark obsidian-teal theme matching the Voice Call Orb with high-contrast inputs and Vichy `#05AD98` accents.
   - Removed `Clerk Session Token (optional for local test)` input field from Settings UI.

---

## Stage 18: Landing Stored Voice, Footer Founder Sign-In & Solo vs Teams Admin Dashboard

### Changes Made (Razorpay / Billing Untouched)
1. **Top Nav & Footer ([`GlobalNav.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/GlobalNav.jsx), [`Footer.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/Footer.jsx)):**
   - Removed `Voice Simulator` link from the navbar.
   - Changed header button from `Admin Sign In` → `Sign In`.
   - Added subtle `Founder / Admin Sign In` (`/sign-in?role=founder`) link in the footer for founder tracking.
2. **Playable Stored Voice Preview in Hero ([`HeroSection.jsx`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/components/marketing/HeroSection.jsx)):**
   - Added clickable **`Play stored voice reply`** buttons directly inside each Extension demo slide (`PR #4512`, `BILL-101`, `Notion PRD`) so visitors can hear & feel the Extension voice answer right on the landing page.
   - Persisted `cognitrag_plan` (`solo` / `teams`) when clicking **Start Solo** or **Start Teams**.
3. **New Backend Endpoints ([`src/api/routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py)):**
   - `GET /api/v1/workspace/documents` — lists indexed docs, inferred app source (`slack`/`github`/`jira`/`notion`), chunk count, and ACL visibility (`public` vs `private`).
   - `GET /api/v1/workspace/members` — lists `workspace_members` plus recent `query_logs` activity.
   - `POST /api/v1/workspace/members/access` — grants or updates a member's access role (`admin` / `member` / `viewer`).
4. **Separate Solo vs Teams Admin Post-OAuth UI ([`integrations/page.js`](file:///c:/AI/Projects/RAG%20SaaS/frontend/app/app/(dashboard)/integrations/page.js)):**
   - Automatically renders **Solo Workspace** or **Teams Admin Console** based on plan (`?plan=` or `localStorage`), with a clean top switcher pill for previewing both.
   - Both views show all **4 Connected Apps** (with accurate doc counts!) and the **Indexed Documents Tracker** (with Public/Private badges).
   - **Teams Admin View** additionally shows **Team Members & Access Control** (active users, query counts, role badges, and UI form to **Grant Access** / toggle Admin vs Member).

### Verified Live Teams ACL Matrix (`b8482901-8fcb-5d31-a7f4-8b7e809990df`)
| Role | Permissions | Query | Chunks | Result |
| :--- | :--- | :--- | :---: | :---: |
| No-Access | `[]` | `BILL-201` | `0` | **PASS** (fail-closed) |
| Regular Member | `["public"]` | `BILL-201` | `5` | **PASS** (shared visible) |
| Regular Member | `["public"]` | `750000 confidential revenue` | **`0`** | **PASS** (zero leak) |
| Admin / Lead | `["public", "admin"]` | `750000 confidential revenue` | **`1`** | **PASS** (`$750,000` found) |

---

## Open Bugs & Next Optimization Targets (Not Yet Changed)

1. **`match_semantic_cache` RPC Signature Mismatch (`PGRST202`):**
   - Code sends `(match_count, match_threshold, p_query_embedding, p_tenant_id, p_user_id)`.
   - Supabase expects `(match_count, match_threshold, p_entity_guard, p_permission_hash, p_tenant_id, query_embedding)`.
   - Fixing this enables **~250 ms** semantic cache hits.
2. **`pgvector` returned `0` hits** on tenant `b8e008d0-a681-501e-af59-9af5d1b4cb71` (while BM25 returned `20`, Neo4j `17`, Exact Bypass `5`). Needs investigation.
3. **Artificial typing delay in `/api/v1/chat/stream` (`src/api/routes.py` line ~193):**
   - `await asyncio.sleep(0.07)` per token adds `+70 ms × token count` to total streaming duration (should be removed for Voice AI).
4. **Voice Fast-Path (Target: 1.0–1.5 s TTFA):**
   - Skip `route_query` + `graph_decision` LLM calls (−5.9 s).
   - Skip Jina rerank when RRF `high_confidence == True` (−1.1 s).
   - Use Groq instead of Vertex `gemini-2.5-flash` for Voice answer generation (−3.0 s).
   - Stream sentence-by-sentence into TTS.
5. **Expired/unreachable tokens:** Refresh `GITHUB_TOKEN`, `SLACK_BOT_TOKEN`, and start/disable `OMNIROUTE`.
