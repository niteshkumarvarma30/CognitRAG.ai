"""
Cognitrag — Low-Latency Voice Fast-Path
Designed for Chrome Extension & real-time Voice AI (< 1.5–2.0s TTFT).

Optimizations vs. full 10-step LangGraph CRAG:
1. Skips route_query LLM call (saves ~2.8–3.3s).
2. Skips graph_decision LLM call (saves ~3.0s).
3. Runs BM25 + Exact ID Bypass + Neo4j Graph immediately in parallel (no waiting for Vertex embed!).
4. Runs Vertex embed + pgvector opportunistically with a tight timeout (never blocks fast hits).
5. Skips Jina cross-encoder rerank when RRF high_confidence is True (saves ~1.1s).
6. Streams concise, voice-ready sentences via Groq (no asyncio.sleep delay).
"""

import os
import re
import time
import concurrent.futures
from typing import Dict, Any, Generator, List, Optional

from openai import OpenAI

from src.ingestion.language_detector import detect_language
from src.retrieval.hybrid import (
    IDENTIFIER_REGEX,
    get_embedding,
    vector_search,
    keyword_search,
    graph_search,
    exact_identifier_search,
    compute_rrf,
)

VOICE_SYSTEM_PROMPT = (
    "You are Cognitrag Voice, a fast and precise engineering assistant. "
    "Answer the user's question in 1 to 2 concise spoken sentences using ONLY the provided context. "
    "CRITICAL LANGUAGE RULE: Match the exact language of the user's ORIGINAL question. "
    "If the user asked in English, reply strictly in English. "
    "If the user asked in Hindi or Hinglish, reply strictly in natural conversational Hinglish (Roman script, easy to speak aloud). "
    "Do NOT use markdown bullets, code fences, tables, or read raw URLs aloud. "
    "If the context does not contain the answer, say so in the same language."
)

# Option B: Vertex AI gemini-2.5-flash PRIMARY (billed to GCP credits, 1M+ TPM)
#           -> Groq fallback chain (qwen/qwen3.8-27b -> openai/gpt-oss-120b -> openai/gpt-oss-20b)
VERTEX_VOICE_MODEL = os.environ.get("VERTEX_MODEL", "gemini-2.5-flash").strip().strip('"').strip("'")
VOICE_MODEL = os.environ.get("VOICE_FAST_MODEL", "qwen/qwen3.8-27b")
VOICE_FALLBACK_MODELS = [
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-120b",
    "openai/gpt-oss-20b",
]

_VERTEX_MODEL_INSTANCE = None
_VERTEX_INIT_FAILED = False


def _get_vertex_model():
    global _VERTEX_MODEL_INSTANCE, _VERTEX_INIT_FAILED
    if _VERTEX_INIT_FAILED:
        return None
    if _VERTEX_MODEL_INSTANCE is not None:
        return _VERTEX_MODEL_INSTANCE
    try:
        import vertexai
        from vertexai.generative_models import GenerativeModel

        project = os.environ.get("GCP_PROJECT_ID", "neon-rampart-475915-m4").strip()
        location = os.environ.get("GCP_LOCATION", "us-central1").strip()
        vertexai.init(project=project, location=location)
        _VERTEX_MODEL_INSTANCE = GenerativeModel(VERTEX_VOICE_MODEL)
        return _VERTEX_MODEL_INSTANCE
    except Exception:
        _VERTEX_INIT_FAILED = True
        return None


def _vertex_gen_config(max_tokens: int) -> Dict[str, Any]:
    return {
        "temperature": 0.0,
        "max_output_tokens": max_tokens,
        "thinking_config": {"thinking_budget": 0},
    }


def _stream_vertex_tokens(prompt_text: str):
    """Yields text chunks from Vertex AI gemini-2.5-flash streaming."""
    model = _get_vertex_model()
    if model is None:
        raise RuntimeError("Vertex AI model unavailable")
    responses = model.generate_content(
        prompt_text,
        generation_config=_vertex_gen_config(1024),
        stream=True,
    )
    for r in responses:
        txt = getattr(r, "text", None)
        if txt:
            yield txt


def _unique_models() -> List[str]:
    seen = set()
    out = []
    for m in VOICE_FALLBACK_MODELS:
        if m and m not in seen:
            seen.add(m)
            out.append(m)
    return out

_GREETING_PATTERN = re.compile(
    r"^\s*(hi+|hii+|hey+|helo+|hello+|namaste|yo|good\s+(morning|afternoon|evening)|"
    r"how\s+(are|r)\s+(you|u)(\s+doing)?|what'?s\s+up|sup|thanks?|thank\s+you|bye|goodbye)"
    r"[\s!?.,]*$",
    re.IGNORECASE,
)


def _quick_smalltalk_reply(query: str) -> Optional[str]:
    """Handle greetings and casual small talk in <1ms with zero DB hits or fake citations."""
    q = (query or "").strip()
    if not _GREETING_PATTERN.match(q):
        return None
    low = q.lower()
    if "how" in low and ("you" in low or " u" in low):
        return "I'm doing great and ready to help. Ask me about any PR, Jira ticket, Slack thread, or Notion doc in your workspace."
    if "thank" in low:
        return "You're welcome! Let me know if you need anything else from your workspace."
    if "bye" in low:
        return "Goodbye! Open the side panel anytime you need answers from your workspace."
    if "namaste" in low:
        return "Namaste! Ask me anything from your connected Slack, Jira, Notion, or GitHub records."
    return "Hi! I'm Cognitrag. Ask me about any ticket, PR, Slack discussion, or doc in English or Hinglish."


_GROQ_CLIENT: Optional[OpenAI] = None


def _get_groq_client() -> OpenAI:
    global _GROQ_CLIENT
    if _GROQ_CLIENT is None:
        _GROQ_CLIENT = OpenAI(
            api_key=os.environ.get("GROQ_API_KEY", "").strip().strip('"').strip("'"),
            base_url="https://api.groq.com/openai/v1",
        )
    return _GROQ_CLIENT


def _translate_hinglish_fast(query: str) -> str:
    """Translate Hinglish query to clean English: Vertex gemini-2.5-flash primary, Groq fallback."""
    prompt = (
        "Translate this Hinglish engineering query into concise English. "
        "Preserve all technical terms, PR numbers, and ticket IDs. "
        f"Output ONLY the English sentence.\n\nQuery: {query}"
    )
    # 1. Primary: Vertex AI gemini-2.5-flash
    try:
        model = _get_vertex_model()
        if model is not None:
            r = model.generate_content(
                prompt,
                generation_config=_vertex_gen_config(512),
            )
            out = (getattr(r, "text", None) or "").strip().strip('"')
            if out:
                return out
    except Exception:
        pass

    # 2. Fallback: Groq
    client = _get_groq_client()
    for model_name in _unique_models():
        try:
            resp = client.chat.completions.create(
                model=model_name,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.0,
                max_tokens=128,
            )
            out = (resp.choices[0].message.content or "").strip().strip('"')
            return out if out else query
        except Exception:
            continue
    return query


def _retrieve_fast(
    tenant_id: str,
    user_id: str,
    query: str,
    user_permissions: List[str],
    arm_timeout_sec: float = 0.85,
) -> tuple[List[Dict[str, Any]], bool, Dict[str, int]]:
    """
    Runs all lexical/graph arms immediately in parallel with a tight timeout.
    Embed + pgvector only runs if already cached or finishes within arm_timeout_sec.
    """
    timings: Dict[str, int] = {}
    t0 = time.time()

    v_res: List[Dict[str, Any]] = []
    k_res: List[Dict[str, Any]] = []
    g_res: List[Dict[str, Any]] = []
    e_res: List[Dict[str, Any]] = []

    has_id = bool(IDENTIFIER_REGEX.search(query))

    def _run_bm25():
        ts = time.time()
        res = keyword_search(tenant_id, query, 15, user_id, user_permissions)
        timings["bm25_ms"] = int((time.time() - ts) * 1000)
        return res

    def _run_exact():
        ts = time.time()
        res = exact_identifier_search(tenant_id, query, 5, user_permissions)
        timings["exact_ms"] = int((time.time() - ts) * 1000)
        return res

    def _run_graph():
        ts = time.time()
        res = graph_search(tenant_id, user_id, query, None, 10)
        timings["graph_ms"] = int((time.time() - ts) * 1000)
        return res

    def _run_vec():
        ts = time.time()
        emb = get_embedding(query)
        res = vector_search(tenant_id, query, emb, 15, user_id, user_permissions)
        timings["vector_ms"] = int((time.time() - ts) * 1000)
        return res

    executor = concurrent.futures.ThreadPoolExecutor(max_workers=4)
    try:
        fk = executor.submit(_run_bm25)
        fg = executor.submit(_run_graph)
        fe = executor.submit(_run_exact) if has_id else None
        # Only launch slow cold vector arm if we don't already have a strong exact-ID query
        fv = None if has_id else executor.submit(_run_vec)

        for fut, target in [(fk, "k"), (fg, "g"), (fe, "e"), (fv, "v")]:
            if fut is None:
                continue
            try:
                data = fut.result(timeout=arm_timeout_sec if target in ("g", "v") else 1.5)
                if target == "k":
                    k_res = data
                elif target == "g":
                    g_res = data
                elif target == "e":
                    e_res = data
                elif target == "v":
                    v_res = data
            except concurrent.futures.TimeoutError:
                timings[f"{target}_timeout"] = 1
            except Exception:
                pass
    finally:
        # Never block fast lexical/graph hits waiting on a slow timed-out vector thread
        executor.shutdown(wait=False, cancel_futures=True)

    fused, high_conf = compute_rrf(
        v_res, k_res, g_res,
        vector_weight=1.5,
        keyword_weight=1.5,
        graph_weight=0.5,
        exact_res=e_res,
        exact_weight=3.0,
    )

    # Dynamic tight context budget for fast voice generation (~4500 chars / top 6 chunks)
    top_docs: List[Dict[str, Any]] = []
    total_chars = 0
    for d in fused:
        c = d.get("content", "")
        if not c:
            continue
        if total_chars + len(c) > 4500 and top_docs:
            break
        top_docs.append(d)
        total_chars += len(c)
        if len(top_docs) >= 6:
            break

    timings["retrieve_total_ms"] = int((time.time() - t0) * 1000)
    return top_docs, high_conf, timings


def _build_citations(docs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    citations = []
    for d in docs[:5]:
        content = d.get("content", "")
        if not content:
            continue
        citations.append({
            "chunk_id": str(d.get("id", "")),
            "snippet": content[:180],
            "source_type": d.get("source_type", "general"),
            "author": d.get("author", "Verified Source"),
            "raw_ref_url": d.get("raw_ref_url"),
            "rrf_score": round(float(d.get("rrf_score", 0.0)), 4),
        })
    return citations


def run_voice_fast_path_stream(
    tenant_id: str,
    query: str,
    user_id: str = "voice_user",
    user_permissions: Optional[List[str]] = None,
    use_rerank_on_low_conf: bool = False,
    chat_history: Optional[List[Dict[str, str]]] = None,
) -> Generator[Dict[str, Any], None, None]:
    """
    Streaming generator yielding real-time events for Voice AI / Chrome Extension:
      - {"event": "meta", "language": ..., "normalized_query": ..., "retrieve_ms": ..., "high_confidence": ...}
      - {"event": "token", "token": ...}
      - {"event": "first_sentence", "text": ..., "ttfs_ms": ...}
      - {"event": "done", "answer": ..., "citations": ..., "metrics": ...}
    """
    if not user_permissions:
        user_permissions = ["public"]

    t_start = time.time()

    # Instant 0ms greeting/small-talk bypass (prevents bogus workspace citations!)
    quick_reply = _quick_smalltalk_reply(query)
    if quick_reply:
        total_ms = int((time.time() - t_start) * 1000)
        yield {
            "event": "meta",
            "language": detect_language(query),
            "normalized_query": query,
            "translate_ms": 0,
            "rerank_ms": 0,
            "retrieve_ms": 0,
            "arm_timings": {},
            "high_confidence": True,
            "chunk_count": 0,
        }
        yield {"event": "token", "token": quick_reply}
        yield {"event": "first_sentence", "text": quick_reply, "ttfs_ms": total_ms}
        yield {
            "event": "done",
            "answer": quick_reply,
            "citations": [],
            "metrics": {
                "model": "fast-greeting",
                "translate_ms": 0,
                "retrieve_ms": 0,
                "rerank_ms": 0,
                "gen_ms": total_ms,
                "ttft_ms": total_ms,
                "ttfs_ms": total_ms,
                "total_ms": total_ms,
                "arm_timings": {},
            },
        }
        return

    lang = detect_language(query)
    normalized_query = query

    translate_ms = 0
    if lang in ("hi-latn", "mixed", "hi"):
        t_tr = time.time()
        try:
            normalized_query = _translate_hinglish_fast(query)
        except Exception:
            normalized_query = query
        translate_ms = int((time.time() - t_tr) * 1000)

    # Phase 2 Tenant-Safe TTL Query Cache (skip when multi-turn follow-up history is present)
    from src.scaling.cache_and_limits import query_cache
    use_cache = not bool(chat_history)
    if use_cache:
        cached = query_cache.get(tenant_id, user_permissions, normalized_query)
        if cached:
            total_ms = int((time.time() - t_start) * 1000)
            c_ans = cached.get("answer") or ""
            c_cites = cached.get("citations") or []
            yield {
                "event": "meta",
                "language": lang,
                "normalized_query": normalized_query,
                "translate_ms": translate_ms,
                "rerank_ms": 0,
                "retrieve_ms": 0,
                "arm_timings": {},
                "high_confidence": True,
                "chunk_count": len(c_cites),
                "cache_hit": True,
            }
            yield {"event": "token", "token": c_ans}
            yield {"event": "first_sentence", "text": c_ans, "ttfs_ms": total_ms}
            yield {
                "event": "done",
                "answer": c_ans,
                "citations": c_cites,
                "metrics": {
                    "model": f"cache:{cached.get('model', 'hit')}",
                    "cache_hit": True,
                    "translate_ms": translate_ms,
                    "retrieve_ms": 0,
                    "rerank_ms": 0,
                    "gen_ms": 0,
                    "ttft_ms": total_ms,
                    "ttfs_ms": total_ms,
                    "total_ms": total_ms,
                    "arm_timings": {},
                },
            }
            return

    # Search using the cleaner English translation (keeps PR/ticket IDs intact)
    top_docs, high_conf, ret_timings = _retrieve_fast(
        tenant_id=tenant_id,
        user_id=user_id,
        query=normalized_query,
        user_permissions=user_permissions,
    )

    rerank_ms = 0
    if use_rerank_on_low_conf and not high_conf and top_docs:
        t_rr = time.time()
        from src.retrieval.nodes import jina_rerank
        reranked = jina_rerank(normalized_query, top_docs, threshold=0.15)
        if reranked:
            top_docs = reranked[:6]
        rerank_ms = int((time.time() - t_rr) * 1000)

    yield {
        "event": "meta",
        "language": lang,
        "normalized_query": normalized_query,
        "translate_ms": translate_ms,
        "rerank_ms": rerank_ms,
        "retrieve_ms": ret_timings.get("retrieve_total_ms", 0),
        "arm_timings": ret_timings,
        "high_confidence": high_conf,
        "chunk_count": len(top_docs),
    }

    context_text = "\n\n---\n\n".join(d.get("content", "") for d in top_docs)
    citations = _build_citations(top_docs)

    if not context_text.strip():
        msg = "I could not find relevant information in your workspace records."
        total_ms = int((time.time() - t_start) * 1000)
        yield {"event": "token", "token": msg}
        yield {
            "event": "done",
            "answer": msg,
            "citations": [],
            "metrics": {
                "translate_ms": translate_ms,
                "retrieve_ms": ret_timings.get("retrieve_total_ms", 0),
                "rerank_ms": rerank_ms,
                "ttft_ms": total_ms,
                "ttfs_ms": total_ms,
                "total_ms": total_ms,
            },
        }
        return

    client = _get_groq_client()
    t_gen = time.time()
    ttft_ms: Optional[int] = None
    ttfs_ms: Optional[int] = None
    answer_parts: List[str] = []
    first_sentence_sent = False

    # Build compact multi-turn memory block (last 4 messages) for natural follow-ups
    history_msgs: List[Dict[str, str]] = []
    if chat_history:
        for h in chat_history[-4:]:
            role = h.get("role")
            content = (h.get("content") or "").strip()
            if role in ("user", "assistant") and content:
                history_msgs.append({"role": role, "content": content[:300]})

    # Build full prompt string for Vertex AI primary
    history_block = ""
    if history_msgs:
        formatted = "\n".join(f"{h['role'].upper()}: {h['content']}" for h in history_msgs)
        history_block = (
            "Previous conversation (background reference ONLY — DO NOT re-answer these questions):\n"
            f"{formatted}\n\n"
        )
    lang_directive = (
        "Reply strictly in ENGLISH only (ignore the language of previous chat turns)."
        if lang == "en"
        else "Reply strictly in natural conversational HINGLISH (Roman script, NOT Devanagari)."
    )
    vertex_prompt = (
        f"{VOICE_SYSTEM_PROMPT}\n\n"
        f"{history_block}"
        f"Context:\n{context_text}\n\n"
        f"CURRENT QUESTION (answer ONLY this question): {normalized_query}\n"
        f"Language instruction: {lang_directive}"
    )

    used_model = f"vertex/{VERTEX_VOICE_MODEL}"
    token_iter = None
    last_err = None

    # 1. Primary: Vertex AI gemini-2.5-flash (GCP credits, 1M+ TPM)
    try:
        v_gen = _stream_vertex_tokens(vertex_prompt)
        first_tok = next(v_gen, None)
        if first_tok is not None:
            def _prepend(first, rest):
                yield first
                for t in rest:
                    yield t
            token_iter = _prepend(first_tok, v_gen)
            used_model = f"vertex/{VERTEX_VOICE_MODEL}"
    except Exception as exc:
        last_err = exc

    # 2. Fallback: Groq model chain (qwen/qwen3.8-27b -> gpt-oss-120b -> gpt-oss-20b)
    if token_iter is None:
        for model_name in _unique_models():
            try:
                g_stream = client.chat.completions.create(
                    model=model_name,
                    messages=[
                        {"role": "system", "content": VOICE_SYSTEM_PROMPT},
                        *history_msgs,
                        {
                            "role": "user",
                            "content": f"Context:\n{context_text}\n\nQuestion: {normalized_query}",
                        },
                    ],
                    temperature=0.0,
                    max_tokens=300,
                    stream=True,
                )
                def _groq_tokens(st):
                    for ch in st:
                        if not ch.choices:
                            continue
                        tk = getattr(ch.choices[0].delta, "content", None)
                        if tk:
                            yield tk
                token_iter = _groq_tokens(g_stream)
                used_model = f"groq/{model_name}"
                break
            except Exception as exc:
                last_err = exc
                continue

    if token_iter is None:
        msg = "Voice model is temporarily rate-limited. Please try again in a moment."
        total_ms = int((time.time() - t_start) * 1000)
        yield {"event": "token", "token": msg}
        yield {
            "event": "done",
            "answer": msg,
            "citations": citations,
            "metrics": {
                "model": "rate_limit_error",
                "error": str(last_err)[:120] if last_err else "",
                "translate_ms": translate_ms,
                "retrieve_ms": ret_timings.get("retrieve_total_ms", 0),
                "ttft_ms": total_ms,
                "ttfs_ms": total_ms,
                "total_ms": total_ms,
            },
        }
        return

    for token in token_iter:
        if not token:
            continue
        now = time.time()
        if ttft_ms is None:
            ttft_ms = int((now - t_start) * 1000)
        answer_parts.append(token)
        yield {"event": "token", "token": token}

        if not first_sentence_sent:
            joined = "".join(answer_parts)
            if re.search(r"[.!?](\s|$)", joined) and len(joined) >= 20:
                first_sentence_sent = True
                ttfs_ms = int((now - t_start) * 1000)
                yield {"event": "first_sentence", "text": joined.strip(), "ttfs_ms": ttfs_ms}

    total_ms = int((time.time() - t_start) * 1000)
    full_answer = "".join(answer_parts).strip()
    if ttft_ms is None:
        ttft_ms = total_ms
    if ttfs_ms is None:
        ttfs_ms = total_ms

    # Write-back into tenant-safe TTL cache
    if use_cache and full_answer:
        query_cache.set(
            tenant_id,
            user_permissions,
            normalized_query,
            {"answer": full_answer, "citations": citations, "model": used_model},
        )

    yield {
        "event": "done",
        "answer": full_answer,
        "citations": citations,
        "metrics": {
            "model": used_model,
            "translate_ms": translate_ms,
            "retrieve_ms": ret_timings.get("retrieve_total_ms", 0),
            "rerank_ms": rerank_ms,
            "gen_ms": int((time.time() - t_gen) * 1000),
            "ttft_ms": ttft_ms,
            "ttfs_ms": ttfs_ms,
            "total_ms": total_ms,
            "arm_timings": ret_timings,
        },
    }
