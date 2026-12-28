# Cognitrag — Git, GitHub CI/CD & Cloud Run Deployment Guide

A plain-English reference covering **every command and concept** from your laptop → GitHub → Google Cloud Run deployment (`https://cognitrag.com`).

---

## 1. The Big Picture Flow

```mermaid
flowchart LR
    Local["Your Laptop<br/>(.env + .env.local)"] -->|"git add / commit / push"| GH["GitHub Repo<br/>(CognitRAG.ai, branch: main)"]
    GH -->|"Auto on push"| CI["GitHub Actions CI<br/>(Python Compile + Next.js Build)"]
    CI -->|"Manual: Run workflow -> both"| CD["Google Cloud Run<br/>(neon-rampart-475915-m4)"]
    CD --> BE["cognitrag-backend<br/>(FastAPI + Voice WS)"]
    CD --> FE["cognitrag-frontend<br/>(Next.js -> cognitrag.com)"]
```

---

## 2. Git Commands Explained (Local → GitHub)

### `git status` / `git status --short`
- **What it does:** Shows every file you added (`??`), modified (`M`), or deleted (`D`) compared to your last commit.
- **Why run it first:** Quick safety check to confirm **no secret files** (`.env`, `credentials/`, `env.cloudrun.yaml`, `Saanjh/`) are going to be uploaded.

### `.gitignore`
- **What it does:** Tells Git which files/folders to **permanently ignore** so they stay only on your laptop.
- **Protected in Cognitrag:** `.env`, `.env.local`, `credentials/`, `env.cloudrun.yaml`, `*.json`, `*.jsonl`, `*.pdf`, `Saanjh/`, `.venv/`, `node_modules/`, `.next/`.

### `git add -A`
- **What it does:** **Stages** every change (new files, edits, **and deletions** of outdated files) into a snapshot box ready to commit.
- **Why `-A`:** Automatically removes deleted legacy folders (like `Evaluation/`, `Advertise Details/`, old pitch decks) on GitHub too — no manual deleting on the GitHub website needed!

### `git commit -m "Your message"`
- **What it does:** Saves the staged snapshot **permanently in your local Git history** with a clear label (like a save point in a game).
- **Important:** A commit only exists on your laptop until you push it.

### `git push origin main`
- **What it does:** Uploads your new commit(s) from your laptop to the **`main`** branch on GitHub (`origin` = `https://github.com/niteshkumarvarma30/CognitRAG.ai.git`).
- **What happens right after push:**
  - GitHub triggers **`.github/workflows/ci-cd.yml`**.
  - `backend-ci` checks all Python files compile cleanly (`python -m compileall -q src`).
  - `frontend-ci` runs `npm ci && npm run build` with production env vars injected.
  - **Does NOT auto-deploy** until you explicitly trigger deployment.

---

## 3. Useful Everyday Git Commands

| Command | What It Does |
|---|---|
| `git log --oneline -n 5` | Shows your last 5 saved commits cleanly. |
| `git diff` | Shows exact line-by-line changes before staging. |
| `git reset HEAD <file>` | Unstages a file if you added it by mistake. |
| `git restore <file>` | Discards unsaved local edits to a single file (be careful!). |
| `git branch --show-current` | Shows which branch you're on (`main`). |
| `git remote -v` | Shows the connected GitHub repository URL. |

---

## 4. GitHub Actions CI/CD Concepts (`.github/workflows/ci-cd.yml`)

- **CI (Continuous Integration):** Automated checks that run on every `push` and `pull_request` to `main` so broken Python or Next.js builds are caught immediately.
- **CD (Continuous Deployment):** Deploying the verified code to Google Cloud Run.
- **`workflow_dispatch` (Manual Safety Gate):** Lets you click **GitHub → Actions → `Cognitrag CI/CD` → Run workflow**, choose `backend`, `frontend`, or `both`, and deploy only when *you* approve.
- **GitHub Secrets & Vars:**
  - `GCP_SA_KEY` — Service Account JSON stored encrypted inside GitHub (used by `google-github-actions/auth@v2`).
  - `GCP_PROJECT_ID` — `neon-rampart-475915-m4`
  - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` — injected during `next build`.
  - `CLOUDRUN_BACKEND_URL` — `https://cognitrag-backend-1082948521029.us-central1.run.app`

---

## 5. Google Cloud Run Deployment Concepts

### Local vs. Production Separation (You Never Edit URLs Back & Forth)
- **Laptop:** Backend reads **`.env`**, Frontend reads **`.env.local`** (`localhost:8000` / `localhost:5173`).
- **Production:** Cloud Run uses **Cloud Run Env Vars** (`ENV=production`, `FRONTEND_URL=https://cognitrag.com`, `QUEUE_BACKEND=pubsub`) — completely separate from Git!
- **Chrome Extension:** Defaults to `env: "prod"` (`https://cognitrag.com` + Cloud Run backend). On your laptop, switch once to `Localhost` inside **⚙️ Settings**.

### Key `gcloud run deploy` Flags Explained
```bash
gcloud run deploy cognitrag-backend \
  --source . \
  --project neon-rampart-475915-m4 \
  --region us-central1 \
  --allow-unauthenticated
```
- **`--source .`:** Builds a Docker container automatically using Cloud Build + your `Dockerfile` and pushes it to Artifact Registry.
- **`--allow-unauthenticated`:** Makes the HTTPS endpoint publicly reachable (your **Clerk JWT verification** inside FastAPI handles user authentication!).
- **`min_instances=1` (recommended):** Keeps 1 container warm 24/7 so Voice WebSockets have **zero cold start**.
- **`concurrency=40–80`:** Lets one container serve 40–80 simultaneous users/WebSockets before spinning up another container.
- **Session Affinity:** Pins an open WebSocket (`WS /api/v1/voice/stt/ws`) to the same container while speaking.
- **Instant Rollback:** In **Cloud Run → Revisions**, you can shift 100% traffic back to any previous healthy revision in **1 click** if a release ever has a bug.

### Manual Backend Env Sync Command (When Env Vars Change)
When you update `env.cloudrun.yaml` locally (never committed to Git!), apply it safely with:
```bash
gcloud run services update cognitrag-backend \
  --env-vars-file env.cloudrun.yaml \
  --region us-central1 \
  --project neon-rampart-475915-m4
```

---

## 6. Post-Deploy Verification Checklist
1. Open `https://cognitrag.com` → verify landing page, **55-Second Walkthrough** video, and **Solo (\$4/mo) / Teams (\$19/mo)** buttons.
2. Check backend health: `https://cognitrag-backend-1082948521029.us-central1.run.app/health`.
3. Download fresh `.zip` from `https://cognitrag.com/downloads/cognitrag-chrome-extension.zip`, test **Clerk Log In**, Voice WS (`~31 ms` finalize), and private-channel block for `Team Member`.
4. Check Founder Console (**Testing & Latency**) to confirm **Vertex `gemini-2.5-flash` primary**, live cache hit rate, and Supabase persistence.
