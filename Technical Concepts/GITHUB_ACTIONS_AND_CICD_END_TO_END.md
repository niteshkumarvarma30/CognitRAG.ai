# GitHub Tabs & CI/CD End-to-End Guide (Beginner-Friendly)

A plain-English guide to every tab inside your **`CognitRAG.ai`** GitHub repository and exactly how **GitHub Actions CI/CD** takes your code from your laptop to **`https://cognitrag.com`**.

---

## 1. Every GitHub Tab Explained

| Tab | Plain-English Meaning | How You Use It for Cognitrag |
|---|---|---|
| **Code** | Your repo's live file explorer (like Google Drive for code, with full version history). | Browse `src/`, `frontend/app/`, `chrome-extension/`, view commit history, and check branches (`main`). |
| **Issues** | A built-in bug & feature to-do list. | Track bugs (e.g., *"Fix KAN-4 citation label"*) or feature ideas so nothing gets forgotten. |
| **Pull requests (PRs)** | A safe review room before merging new code into `main`. | When working on a branch or with a teammate, open a PR to review diffs and run CI checks **before** touching `main`. |
| **Agents** | GitHub's AI coding agent workspace (assign issues/tasks to AI agents). | Optional — lets GitHub AI agents open draft PRs on tasks you assign. |
| **Actions** | **Your automated robot server (CI/CD engine)!** | Automatically compiles Python, builds Next.js, and (when you click **Run workflow**) deploys **Cognitrag** to Google Cloud Run. |
| **Projects** | A Kanban / roadmap board (like Jira or Trello inside GitHub). | Group Issues/PRs into *To Do → In Progress → Done* for launch planning. |
| **Wiki** | Optional documentation pages hosted inside GitHub. | You already keep cleaner Markdown docs directly inside `Technical Concepts/`. |
| **Security and quality** | Automated safety scanner (leaked keys, vulnerable npm/pip packages, Dependabot alerts). | **Notice your `(1)` badge!** Click it to check if any dependency has an upgrade warning — keep an eye on it so no secret ever leaks. |
| **Insights** | Charts & analytics for your repository. | Shows commit activity, contributors, traffic, and dependency graph. |
| **Settings** | Control panel for the whole repository. | **Where we store encrypted secrets** (**Settings → Secrets and variables → Actions**): `GCP_SA_KEY`, `GCP_PROJECT_ID`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. |

---

## 2. What Is CI/CD?

- **CI = Continuous Integration (Automatic Quality Check):**
  Every time you run `git push`, GitHub rents a temporary blank Linux computer (a **runner**), downloads your code, and tests that:
  1. All Python files compile without syntax errors (`backend-ci`).
  2. The Next.js frontend builds cleanly (`frontend-ci`).
  If something is broken, you get a **red ❌** immediately instead of breaking live users!
- **CD = Continuous Deployment (Automatic Publishing to Cloud Run):**
  Takes that verified code and deploys it to **Google Cloud Run** so live **`https://cognitrag.com`** updates with zero manual server SSH or Docker commands.

---

## 3. How **Actions** Works End-to-End in Cognitrag

Your workflow lives in **`.github/workflows/ci-cd.yml`**:

```mermaid
flowchart LR
    Push["git push origin main"] --> Runner["GitHub Actions Runner<br/>(Fresh Ubuntu VM)"]
    Runner --> BE_CI["Job 1: backend-ci (6s)<br/>python -m compileall -q src"]
    Runner --> FE_CI["Job 2: frontend-ci (34s)<br/>npm ci && npm run build"]
    BE_CI --> Gate{"Manual Trigger?<br/>(Run workflow -> both)"}
    FE_CI --> Gate
    Gate -- "No (just push)" --> Stop["✅ Safe Stop<br/>(Live site untouched)"]
    Gate -- "Yes (you clicked Run)" --> Auth["Login to GCP<br/>(secrets.GCP_SA_KEY)"]
    Auth --> DeployBE["Deploy cognitrag-backend<br/>to Cloud Run"]
    Auth --> DeployFE["Deploy cognitrag-frontend<br/>to Cloud Run"]
    DeployFE --> Live["https://cognitrag.com<br/>is Updated!"]
```

### Key Words You See Inside the **Actions** Tab
- **Workflow:** The whole YAML recipe (`Cognitrag CI/CD`).
- **Trigger (`on:`):** What starts the workflow (`push`, `pull_request`, or manual `workflow_dispatch`).
- **Job:** A big parallel task running on its own fresh Ubuntu machine (`backend-ci`, `frontend-ci`, `deploy-cloudrun`).
- **Step:** One single command inside a job (e.g., `npm ci`, `npm run build`, `gcloud run deploy`).
- **Runner:** GitHub's temporary virtual computer — created fresh for every run and destroyed right after it finishes.
- **Secrets vs. Variables:**
  - **Secrets (🔒 encrypted, hidden forever):** Passwords, API keys, service-account JSON (`GCP_SA_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`).
  - **Variables (plain text, non-sensitive):** Public URLs/regions (`CLOUDRUN_BACKEND_URL`, `GCP_REGION`).
- **Green ✅ / Yellow ⚠️ / Red ❌:**
  - **Green ✅:** Passed cleanly.
  - **Yellow ⚠️:** Passed with a harmless notice (like Node.js 20 deprecation warnings).
  - **Red ❌:** Failed — click the red step to read the exact error line.

---

## 4. Your 3-Step Deploy Routine Forever
1. **Test on localhost** → `git add -A` → `git commit -m "..."` → `git push origin main`.
2. **Wait ~40 seconds** → verify both CI jobs turn **Green ✅** in **Actions**.
3. **Click `Cognitrag CI/CD` → `Run workflow` → choose `both`** → deploys directly to **Google Cloud Run** (`cognitrag.com`).
