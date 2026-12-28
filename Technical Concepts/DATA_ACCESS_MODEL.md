# Cognitrag — Data Access Model (Solo, Team Leader & Team Members)

This document describes how authentication, passwords, OAuth setup, dashboards, and permission filtering work across **Solo** and **Teams** workspaces in Cognitrag.

---

## 1. Where Each Role Signs Up, Connects & Uses Cognitrag

| Role | Plan / Seats | Where They Sign Up & Connect | Where They Ask Questions | Data Access |
| :--- | :--- | :--- | :--- | :--- |
| **Solo User** | `$29/mo` (1 Seat) | **Cognitrag Website** (connects their own 4 apps) | **Chrome Extension** (same email) | **All of their own synced data** |
| **Team Admin / Leader** | `$99/mo` (10 Seats) | **Cognitrag Website** (connects Slack, Jira, Notion, GitHub once + adds member emails in `/team-access`) | **Chrome Extension** (same email) | **Full (`public + admin`)** — includes private channels like `#exec-private` |
| **Team Member** | Included in Team's 10 seats | **Chrome Extension only** (uses the exact email added by Team Admin) | **Chrome Extension** | **Only what Admin assigns** (`public` by default; private channels blocked) |

---

## 2. How Passwords & Login Work (Clerk vs Supabase)

- **Passwords are managed 100% by Clerk — NOT Supabase.**
- Supabase **never stores passwords**. It only stores:
  - Workspaces (`tenants`)
  - Membership & roles (`workspace_members`: email/user_id + `admin` / `member` / `viewer`)
  - Synced documents & chunk ACLs (`documents`, `document_chunks`, `source_access_grants`)
- **Different people use different emails:**
  - Team Admin uses their own email (e.g., `founder@company.com`).
  - Each Team Member uses their own work email (e.g., `rahul@company.com`).
- **Two login options (via Clerk):**
  1. **Google / GitHub SSO:** Zero separate password needed.
  2. **Email + Password:** Each user creates their own Cognitrag password inside Clerk (does **not** have to match their Gmail/work email password). Clerk handles hashing, verification, password resets, and sessions.
- **Uninvited emails get nothing (fail-closed):** If an email is not added by the Team Admin in `/team-access`, the backend returns **`0` chunks**.

---

## 3. Post-Login UI & Isolation

- **No `Ask Brain` in Web Dashboard:** All Q&A happens inside the **Chrome Extension Side Panel** (Voice & Text in English & Hinglish).
- **Strict Plan-Locked UI (no cross-view switcher):**
  - **Solo** lands on `/integrations` (4 Connected Apps + Indexed Documents tracker with **Delete** action) + **`Manage Subscription`** (`/settings`, includes Chrome Extension strip & Razorpay billing).
  - **Teams Admin** lands on `/integrations` (4 Connected Apps + `10 Seats` KPI + Indexed Documents tracker with **Delete** action) + **`Manage Subscription`** (`/settings`) + **`Team Access Settings`** (`/team-access`) to add member emails, assign roles, and track Extension usage.
  - **Founder / Admin Sign In** lives subtly in the landing page footer (`/sign-in?role=founder`).

---

## 4. How Synced Chunks Are Tagged (`allowed_entities`)

- Public sources (`#eng-standup`, Jira, Notion, GitHub) → `["public"]`
- Private Slack channels (`#exec-private`) → `["slack:<channel_id>", "#<channel_name>", "admin"]`
- Database-level ACL filtering runs **before** the LLM ever sees any text (`0` leaks verified live across both Solo 9/9 and Teams ACL 3/3 Voice tests).

---

## 5. Production Security Flow

```mermaid
flowchart LR
    U[User Query in Extension] --> Auth[Clerk Auth + Workspace Lookup]
    Auth --> Perms["Resolve user_permissions\n(tenants / workspace_members / external_identities / source_access_grants)"]
    Perms --> DB[(Supabase ACL Filter\nallowed_entities)]
    DB -->|Matching chunks only| LLM[Answer + Verified Citations]
```

## One Important Note (Before Production)

Right now, the database-level ACL filter and private-channel tagging are working and verified. The one piece still wired for local testing is the Chrome Extension dropdown (`Team Member` vs `Admin / Exec`) in [sidepanel.js](file:///c:/AI/Projects/RAG%20SaaS/chrome-extension/sidepanel.js). Before real team rollout, the backend should **ignore** client-sent `user_permissions` and automatically resolve each user's allowed entities from their authenticated Clerk login + `workspace_members` / `external_identities` / `source_access_grants` tables in Supabase.

---

## 6. Server-Side ACL Resolver (Implemented)

The backend enforcement layer is implemented in [acl_resolver.py](file:///c:/AI/Projects/RAG%20SaaS/src/security/acl_resolver.py) and wired into `POST /api/v1/voice/query` ([routes.py](file:///c:/AI/Projects/RAG%20SaaS/src/api/routes.py)):

- **Authenticated request (`Authorization: Bearer <token>`):**
  - Verifies the Clerk JWT via `CLERK_ISSUER_URL` JWKS (in local dev when `CLERK_ISSUER_URL` is unset, accepts a plain user ID token for testing).
  - **Ignores** client-sent `user_permissions` completely.
  - Resolves real access directly from Supabase using the live schema:
    - `tenants.owner_user_id`
    - `workspace_members` (`tenant_id`, `user_id`, `role`)
    - `external_identities` (`tenant_id`, `user_id`, `provider`, `external_id`)
    - `source_access_grants` (`tenant_id`, `source_type`, `source_native_id`, `is_private`, `allowed_member_ids`, `audience_mode`, `display_name`)
- **Unauthenticated request (no Bearer token):**
  - `ENV=production` → **Fail-closed** (`[]`, zero data returned).
  - `ENV != production` (local dev) → Falls back to the Chrome Extension Role dropdown (`Team Member` vs `Admin / Exec`) for easy local testing.
- **Stale table names fixed:** All backend references to `workspace_memberships` were updated to `workspace_members` in [auth.py](file:///c:/AI/Projects/RAG%20SaaS/src/middleware/auth.py), [security_routes.py](file:///c:/AI/Projects/RAG%20SaaS/src/api/security_routes.py), and [workspace_routes.py](file:///c:/AI/Projects/RAG%20SaaS/src/api/workspace_routes.py).

### Verified Smoke Test Matrix

| Case | Result | Status |
| :--- | :--- | :---: |
| Authenticated non-member sending fake `["public", "admin"]` | `('user_fake_stranger', [], 'server_acl')` | **Blocked (PASS)** |
| Local dev without token (`Team Member`) | `('dev_local_user', ['public'], 'dev_fallback')` | **PASS** |
| Production (`ENV=production`) without token | `('anonymous', [], 'fail_closed')` | **Blocked (PASS)** |


---

## App Registration Requirement (Slack, Jira, Notion & GitHub)

Only **one** person per team — the **Team Admin** — needs to connect the 4 apps via OAuth. **Team Members** do **not** need OAuth connections or accounts in all 4 apps to ask questions inside Cognitrag.

| Role | Must have Slack / Jira / Notion / GitHub accounts? | How Access Works |
| :--- | :---: | :--- |
| **Solo User** (\$4/mo) | **Yes** | Signs up on `cognitrag.com`, names their workspace once, connects & ingests their own 4 apps via OAuth, and uses the Chrome Extension with the same Clerk login. |
| **Team Admin** (\$19/mo, 10 Seats) | **Yes** | Signs up on `cognitrag.com`, names the workspace once, connects & ingests the team's 4 apps **once** via OAuth, and approves member emails in **Team Access Settings**. |
| **Team Member** | **No** | Signs up / logs in **only** inside the Chrome Extension via **Clerk** (Password, Google, or GitHub). Searches the already-synced workspace data with zero app OAuth needed. *(Note: clicking an original source citation link opens that app directly in a browser tab, where that app itself may ask the user to sign in.)* |

---

## Teams Onboarding, Clerk Auth & History Privacy Flow

1. **Workspace Naming (One-Time Setup):**
   - After signup on `cognitrag.com`, **Solo** and **Team Admin** users set their **Workspace Name** once (`POST /api/v1/workspace/profile`). They are never prompted again on future logins.
   - Approved **Team Members** automatically see their **Team Admin's Workspace Name** inside the Chrome Extension after login.
2. **Real Clerk Authentication for Chrome Extension (`/extension-auth`):**
   - **Solo** & **Team Admin:** **Log In Only** inside the Extension (via Clerk Password, Google, or GitHub).
   - **Team Member:** **Sign Up / Log In** inside the Extension via Clerk.
   - Backend `POST /api/v1/extension/check-access` **requires** a valid `Authorization: Bearer <clerk_jwt>` token verified against the Clerk issuer's public JWKS (`/.well-known/jwks.json`). Bare email-only logins are blocked (`401 Unauthorized`).
3. **Access Request & Approval Flow:**
   - Pre-granted emails unlock immediately upon Clerk login.
   - Unapproved Team Members see a **Request Access** box inside the Extension (`POST /api/v1/extension/request-access`).
   - Team Admin approves in **`cognitrag.com/team-access`** (`Approve Member` = shared/public only; `Approve Admin` = shared + private channels).
4. **Conversation History & Privacy Rules:**
   - **Solo:** Sees their own full conversation history grouped by date in **both** Extension UI and Web UI (`/history`).
   - **Team Member:** Sees their own full conversation history grouped by date inside the Extension UI.
   - **Team Admin:** Sees **only their own** conversations inside the Extension UI; in Web UI (`/history`), sees **My History** (own Q&A) plus **Team Member Activity** (**metadata only**: email, signup date, last login, conversation dates & counts — **never** team members' actual chat content).
