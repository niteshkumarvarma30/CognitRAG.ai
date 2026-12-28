# Cognitrag — Deployed Endpoints, Localhost Isolation & GitHub CI/CD Guide

> **Safety Note:** Nothing was deployed or pushed to GitHub / Google Cloud. All live secrets remain strictly in local `.env` / `env.cloudrun.yaml` (never committed).

---

## 1. Preserved Environment Endpoints (Localhost vs. Production)

| Setting | Localhost (Current Testing) | Google Cloud Run (Production) |
| :--- | :--- | :--- |
| **GCP Project** | — | `neon-rampart-475915-m4` |
| **GCP Region** | — | `us-central1` |
| **Backend API (`API_BASE_URL` / `NEXT_PUBLIC_API_URL`)** | `http://localhost:8000` (rewrite: `http://127.0.0.1:8000`) | `https://cognitrag-backend-1082948521029.us-central1.run.app` |
| **Frontend App (`FRONTEND_URL`)** | `http://localhost:5173` | `https://cognitrag-frontend-1082948521029.us-central1.run.app` |
| **OAuth Redirect Pattern** | `http://localhost:8000/api/v1/integrations/<provider>/callback` | `https://cognitrag-backend-1082948521029.us-central1.run.app/api/v1/integrations/<provider>/callback` |
| **Supabase URL** | `https://hwrkmkakmzxwqxxzruek.supabase.co` | `https://hwrkmkakmzxwqxxzruek.supabase.co` |
| **Neo4j URI** | `neo4j+ssc://7ef69aac.databases.neo4j.io` *(active)* | **UPDATE BEFORE DEPLOY:** `env.cloudrun.yaml` still has old deleted `neo4j+s://ada75ce7.databases.neo4j.io`! |
| **Models** | `VERTEX_MODEL=gemini-2.5-flash`, `VERTEX_EMBEDDING_MODEL=text-embedding-004`, `VOICE_FAST_MODEL=openai/gpt-oss-20b` | Same |

> [!WARNING]
> Before any future Cloud Run deploy:
> 1. Update `NEO4J_URI`, `NEO4J_USERNAME`, and `NEO4J_PASSWORD` in your Cloud Run secrets/`env.cloudrun.yaml` to the new `7ef69aac` instance (use `neo4j+s://` on Linux Cloud Run containers first; switch to `neo4j+ssc://` only if TLS chain fails).
> 2. Refresh expired `GITHUB_TOKEN` and `SLACK_BOT_TOKEN`.
> 3. Remove `OMNIROUTE_API_BASE=http://localhost:20128/v1` from production Cloud Run env.
> 4. Register **both** localhost and production OAuth callback URLs inside Notion, GitHub, Slack, Jira, and Google Cloud OAuth apps so switching between localhost and prod works cleanly without editing provider apps every time.

---

## 2. How Localhost vs. Production Never Collide

- **Local Development:**
  - Backend reads `.env` (`API_BASE_URL=http://localhost:8000`, `FRONTEND_URL=http://localhost:5173`).
  - Frontend reads `frontend/app/.env.local` (`NEXT_PUBLIC_API_URL=http://localhost:8000`, `BACKEND_INTERNAL_URL=http://127.0.0.1:8000`).
  - Chrome Extension reads its **Environment Switcher** (`Localhost` = `http://localhost:8000` vs. `Production` = `https://cognitrag-backend-1082948521029.us-central1.run.app`) stored in `chrome.storage.local`!
- **Production (Cloud Run):**
  - Never relies on `.env` or `.env.local` from your laptop.
  - Gets all endpoints and secrets from **GitHub Actions Secrets** / **Google Secret Manager** at deploy time.

---

## 3. GitHub Actions CI/CD Workflow (`.github/workflows/ci-cd.yml`)

A safe workflow template has been added at [`.github/workflows/ci-cd.yml`](file:///c:/AI/Projects/RAG%20SaaS/.github/workflows/ci-cd.yml):
1. **CI Job (`ci`) — runs on every PR / push to `main`:**
   - Syntax-checks Python backend (`py_compile` across `src/`).
   - Builds the Next.js frontend (`npm ci && npm run build`) with zero deployment.
2. **Deploy Job (`deploy-cloudrun`) — manual only (`workflow_dispatch`) for now:**
   - Uses **GitHub Environment `production`** and **Workload Identity Federation / GCP Service Account Secret**.
   - Never runs automatically while you are testing locally.

### One-Time GitHub Secrets to Add Later (When Ready to Enable CD)
In GitHub Repo → **Settings → Secrets and variables → Actions**:
- `GCP_PROJECT_ID` = `neon-rampart-475915-m4`
- `GCP_REGION` = `us-central1`
- `GCP_SA_KEY` = JSON key of a Cloud Run deployer service account
- `CLOUDRUN_BACKEND_URL` = `https://cognitrag-backend-1082948521029.us-central1.run.app`
- `CLOUDRUN_FRONTEND_URL` = `https://cognitrag-frontend-1082948521029.us-central1.run.app`
- `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = your Clerk publishable key

*(Store runtime API keys in Google Secret Manager or Cloud Run service env vars — never commit `.env` or `env.cloudrun.yaml` to Git!)*

---

## 4. Recommended Local Run Commands

```powershell
# Terminal 1 — Backend (http://localhost:8000)
& "c:\AI\Projects\RAG SaaS\.venv\Scripts\python.exe" -m uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload

# Terminal 2 — Frontend (http://localhost:5173)
cd "c:\AI\Projects\RAG SaaS\frontend\app"
npm run dev

# Chrome Extension — Load unpacked
# Open chrome://extensions -> Enable Developer Mode -> Load unpacked -> select c:\AI\Projects\RAG SaaS\chrome-extension
```
