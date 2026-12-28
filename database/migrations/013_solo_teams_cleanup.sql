-- ============================================================================
-- CognitRAG Migration 013: Drop 7 Eval Tables & Organize Solo/Teams Schema
-- Run this in Supabase SQL Editor (https://supabase.com/dashboard -> SQL Editor)
-- ============================================================================

-- 1. Drop Evaluation & Benchmarking tables (explicitly approved for removal)
DROP TABLE IF EXISTS public.eval_raw_traces CASCADE;
DROP TABLE IF EXISTS public.eval_run_traces CASCADE;
DROP TABLE IF EXISTS public.eval_benchmark_results CASCADE;
DROP TABLE IF EXISTS public.eval_benchmark_runs CASCADE;
DROP TABLE IF EXISTS public.eval_runs CASCADE;
DROP TABLE IF EXISTS public.eval_document_chunks CASCADE;
DROP TABLE IF EXISTS public.eval_documents CASCADE;

-- 2. Align semantic_cache vector dimension to 768 (matches Vertex text-embedding-004)
--    and remove outdated mismatch note. Uncomment ONLY if you want to recreate cache:
-- TRUNCATE TABLE public.semantic_cache;
-- ALTER TABLE public.semantic_cache
--   ALTER COLUMN query_embedding TYPE vector(768);

-- 3. Optional cleanup of legacy duplicate tables (review before uncommenting):
--    Use `workspace_members` as canonical membership table (with plan: solo | teams)
--    and `fact_memory` as canonical user fact store.
-- DROP TABLE IF EXISTS public.user_facts CASCADE;
-- DROP TABLE IF EXISTS public.workspace_users CASCADE;

-- 4. Verify remaining public tables
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
ORDER BY table_name;
