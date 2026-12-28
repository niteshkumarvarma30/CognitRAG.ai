# Cognitrag — Workspace Setup, Auth, Access Control & Chrome Extension Guide

Here is exactly how setup, Auth, access, and day-to-day usage work across the **Cognitrag Website**, **Slack / Jira / Notion / GitHub**, and the **Chrome Extension**.

Cognitrag follows the standard **B2B Workspace model**—you do **not** manually configure OAuth inside every employee's Chrome Extension.

---

## 1. The Big Split: Website (Admin Setup) vs. Chrome Extension (Daily Use)

| Where | Who Uses It | What Happens There |
| :--- | :--- | :--- |
| **Cognitrag Web App** (`frontend/` — separate website) | **Admin / Founder** (once) | 1. Signs up with **Clerk** & creates a **Workspace** ([`src/api/workspace_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/workspace_routes.py)).<br>2. Connects **Slack, GitHub, Notion, Jira, Google Drive** once via OAuth (saved in `tenant_integrations`).<br>3. Picks which channels/repos/pages/projects to sync.<br>4. Invites teammates into the Workspace (`workspace_memberships`). |
| **Chrome Extension** (Side Panel + Voice) | **Every Team Member** (daily) | 1. Installs the extension.<br>2. Clicks **"Sign in with Cognitrag"** (reuses the **exact same Clerk login** — zero OAuth setup!).<br>3. Automatically gets the workspace `tenant_id` and their role/permissions from `GET /api/v1/me`.<br>4. Uses Voice/Text right beside **Slack, Jira, Notion, or GitHub**. |

---

## 2. How Access & Identity Flow (Admin → Team → Permissions)

```mermaid
flowchart TD
    subgraph SETUP ["1. One-Time Admin Setup (Cognitrag Website)"]
        ADM["Company Admin (Clerk org:admin)"]
        WS["Creates Workspace\n(workspaces + tenant_id)"]
        OAUTH["Connects Slack / GitHub / Jira / Notion\n(OAuth tokens -> tenant_integrations)"]
        SYNC["Selects Channels / Repos / Projects\n(Ingests into Supabase + Neo4j with allowed_entities)"]
        INV["Invites Team by Email / Domain / SSO\n(workspace_memberships)"]
    end

    subgraph ACCESS ["2. Employee Onboarding (30 seconds)"]
        DEV["Developer / PM"]
        EXT["Installs Chrome Extension"]
        AUTH["Signs In via Clerk JWT\n(No Slack/Jira OAuth needed again!)"]
        ME["GET /api/v1/me\nLoads workspace_id, role & user_permissions"]
    end

    subgraph USE ["3. Daily Usage (Extension + Bots)"]
        PAGE["Extension reads active tab\n(e.g. Jira BILL-101 / GitHub PR #45)"]
        VOICE["User asks via Voice (Pipecat)\nor Text in Side Panel"]
        BOT["Or tags @Cognitrag inside\nSlack / GitHub PR / Jira"]
        ACL["Fail-Closed ACL Filter\n(allowed_entities + audience.py)"]
        ANS["Answer + Clickable Source Citations"]
    end

    ADM --> WS --> OAUTH --> SYNC
    WS --> INV --> DEV
    DEV --> EXT --> AUTH --> ME
    ME --> PAGE --> VOICE --> ACL --> ANS
    ME --> BOT --> ACL --> ANS
```

---

## 3. Key Questions & Answers

### Q1: Who integrates Cognitrag?
**The Workspace Admin (once per company/team).**  
Regular employees **never** need to paste API keys or connect GitHub/Jira/Slack OAuth tokens—the admin connects them once in the Cognitrag web dashboard ([`src/api/integration_routes.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/integration_routes.py)), and those tokens live centrally in `tenant_integrations`.

### Q2: Does the admin assign access by username or ID?
**By Workspace Membership (Email invite / Clerk Org), not raw platform usernames.**
- [`src/auth/clerk.py`](file:///c:/AI/Projects/RAG%20SaaS/src/auth/clerk.py) verifies each user's **Clerk JWT** (`user_id`, `org_id`, `org_role`, `email`) locally via JWKS with zero round-trips.
- The admin invites teammates by **email** (or auto-joins by company domain like `@acme.com` via Clerk Organizations).
- That creates a row in `workspace_memberships` (`user_id`, `workspace_id`, `role`).

### Q3: Once inside a group/team, can anyone access everything?
**No — access is still fail-closed per document (`allowed_entities`).**
- During ingestion, every chunk stores `allowed_entities` (e.g., `["public"]`, or specific Slack channel/team IDs).
- **In private queries (Chrome Extension / Web App):** Retrieval checks the user's `user_permissions`—if a user isn't allowed to see a private chunk, **0 chunks are returned** for it.
- **In shared surfaces (Slack channels, GitHub PR comments):** [`src/permissions/audience.py`](file:///c:/AI/Projects/RAG%20SaaS/src/permissions/audience.py) (`filter_citations_for_audience`) hides restricted citations so a bot replying in `#general` never leaks private data from `#exec-finance`.

### Q4: How do users actually use it inside Slack, Jira, Notion, and GitHub?
Two ways that work together:
1. **Chrome Extension Side Panel (Personal + Voice AI / Pipecat):**
   - Works on **every** web app automatically (Slack web, Jira, Notion, GitHub, Meet).
   - User doesn't even have to switch tabs—the extension reads the current URL/ticket ID (`PR #45`, `BILL-101`) and sends it with their voice/text query to `POST /api/v1/voice/query` (or a Pipecat WebSocket).
2. **Native Bots (Shared Team Surface — wired via webhooks):**
   - Because the backend already has webhooks ([`src/api/webhooks.py`](file:///c:/AI/Projects/RAG%20SaaS/src/api/webhooks.py)), teammates can also mention `@Cognitrag` inside a Slack thread or PR comment—everyone in the channel sees the answer filtered by `audience.py`.

---

## 4. Recommended Rollout Order

1. **Cognitrag Website (already exists):** Keep all Admin OAuth, repo/channel picking, billing, and member invites here.
2. **Chrome Extension Auth:** Open the Clerk sign-in page (or pass the Clerk session JWT from the website tab) → call `GET /api/v1/me` → store `workspace_id` (`tenant_id`).
3. **Pipecat Voice Layer:** Plug Pipecat directly in front of [`run_voice_fast_path_stream`](file:///c:/AI/Projects/RAG%20SaaS/src/retrieval/voice_fast_path.py) so every authenticated extension user immediately gets real-time Voice AI scoped to their workspace & permissions.
