-- =============================================================================
-- Cognitrag — Phase 2 Stateless Multi-Instance Migration (Supabase Postgres)
-- Replaces local .json files so multiple Cloud Run API containers share state.
-- Safe & idempotent: uses IF NOT EXISTS everywhere.
-- Run this in Supabase Dashboard -> SQL Editor.
-- =============================================================================

-- 1. Voice & Text Conversation History (replaces conversation_sessions.json)
CREATE TABLE IF NOT EXISTS public.conversation_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    user_id TEXT NOT NULL,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    mode TEXT NOT NULL DEFAULT 'voice' CHECK (mode IN ('voice', 'text')),
    query TEXT NOT NULL,
    answer TEXT NOT NULL DEFAULT '',
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conv_tenant_user_created
    ON public.conversation_sessions (tenant_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_conv_tenant_date
    ON public.conversation_sessions (tenant_id, session_date DESC);


-- 2. User Login / Auth Activity Metadata (replaces user_auth_activity.json)
CREATE TABLE IF NOT EXISTS public.user_auth_activity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    login_count INT NOT NULL DEFAULT 1,
    UNIQUE (tenant_id, email)
);

CREATE INDEX IF NOT EXISTS idx_auth_act_tenant
    ON public.user_auth_activity (tenant_id, last_login_at DESC);


-- 3. Extension Access Requests (replaces access_requests.json)
CREATE TABLE IF NOT EXISTS public.extension_access_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    target TEXT DEFAULT '',
    note TEXT DEFAULT '',
    tenant_id UUID NULL,
    workspace_name TEXT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_ext_req_tenant_status
    ON public.extension_access_requests (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_ext_req_email
    ON public.extension_access_requests (email);


-- 4. Registered Extension Member Emails (replaces extension_members.json)
CREATE TABLE IF NOT EXISTS public.extension_members (
    email TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 5. Voice / RAG Latency Telemetry (replaces latency_metrics.json)
-- Tip: Keep 30-90 days hot here; archive older rows to BigQuery.
CREATE TABLE IF NOT EXISTS public.latency_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stage TEXT NOT NULL,
    user_id TEXT NOT NULL DEFAULT 'voice_test',
    duration_ms DOUBLE PRECISION NOT NULL DEFAULT 0,
    meta JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_latency_stage_created
    ON public.latency_metrics (stage, created_at DESC);


-- 6. Incremental Delta-Sync Hashes (replaces content_hashes.json)
CREATE TABLE IF NOT EXISTS public.content_hashes (
    tenant_id UUID NOT NULL,
    source_path TEXT NOT NULL,
    sha256_hash TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, source_path)
);


-- 7. Atomic Site & Extension Counters (replaces site_visits.json & extension_downloads.json)
CREATE TABLE IF NOT EXISTS public.site_counters (
    counter_key TEXT PRIMARY KEY,
    total BIGINT NOT NULL DEFAULT 0,
    today BIGINT NOT NULL DEFAULT 0,
    counter_date DATE NOT NULL DEFAULT CURRENT_DATE,
    last_updated TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.site_counters (counter_key, total, today)
VALUES
    ('site_visits', 0, 0),
    ('extension_downloads', 0, 0)
ON CONFLICT (counter_key) DO NOTHING;


-- 8. Optional Hot-Table Performance Check (uncomment if not already indexed)
-- CREATE INDEX IF NOT EXISTS idx_doc_chunks_tenant_perms
--     ON public.document_chunks USING GIN (permissions);
-- CREATE INDEX IF NOT EXISTS idx_doc_chunks_tenant_id
--     ON public.document_chunks (tenant_id);
-- CREATE INDEX IF NOT EXISTS idx_doc_chunks_embedding_hnsw
--     ON public.document_chunks USING hnsw (embedding vector_cosine_ops);
