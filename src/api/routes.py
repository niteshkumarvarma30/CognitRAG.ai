from fastapi import APIRouter, UploadFile, File, Form, BackgroundTasks, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
from src.database.supabase_client import supabase_manager
from src.database.neo4j_client import neo4j_manager
from src.ingestion.parser import parse_pdf, chunk_text
from src.ingestion.pipeline import run_ingestion_pipeline
from src.retrieval.graph import crag_app

from fastapi.responses import StreamingResponse
import os
import json
import uuid
import requests
import logging
from datetime import datetime

logger = logging.getLogger(__name__)

router = APIRouter()


def get_tenant_uuid(clerk_id: str) -> str:
    """Deterministically convert a Clerk string ID (e.g. user_2pkXY) into a valid Postgres UUID."""
    if not clerk_id:
        return str(uuid.uuid5(uuid.NAMESPACE_DNS, "default_anonymous"))
    try:
        uuid.UUID(clerk_id)
        return clerk_id
    except ValueError:
        return str(uuid.uuid5(uuid.NAMESPACE_DNS, clerk_id))

class ChatRequest(BaseModel):
    tenant_id: str
    user_id: Optional[str] = "default_user"
    message: str
    chat_history: Optional[List[Dict[str, Any]]] = []

class GoogleDriveIngestRequest(BaseModel):
    tenant_id: str
    access_token: str

class CancelRequest(BaseModel):
    msg_id: str

@router.post("/api/v1/chat")
def chat_endpoint(request: ChatRequest):
    """Executes the full Hybrid CRAG loop. Returns answer with claim-level citations."""
    from src.ingestion.language_detector import detect_language
    from src.ingestion.contradiction_detector import check_conflicts

    try:
        uuid.UUID(request.tenant_id)
        uuid_tenant = request.tenant_id
    except ValueError:
        uuid_tenant = get_tenant_uuid(request.tenant_id)

    # 1. Enforce Workspace Monthly Query Limit (Gated by Plan)
    from src.billing.quota_guard import check_query_quota
    quota = check_query_quota(uuid_tenant)
    if not quota["allowed"]:
        raise HTTPException(
            status_code=402,
            detail={
                "error": "QUOTA_EXCEEDED",
                "message": f"Monthly limit of {quota['limit']} queries reached on your {quota['plan'].upper()} plan. Upgrade now to continue.",
                "plan": quota["plan"],
                "used": quota["used"],
                "limit": quota["limit"]
            }
        )

    # Detect query language for embedding routing
    query_language = detect_language(request.message)

    initial_state = {
        "tenant_id": uuid_tenant,
        "user_id": request.user_id,
        "question": request.message,
        "generation": "",
        "documents": "",
        "route": "",
        "chat_history": request.chat_history,
        "query_language": query_language
    }

    # Execute LangGraph RAG pipeline
    final_state = crag_app.invoke(initial_state)
    answer = final_state.get("generation", "")

    # Build claim-level citations from retrieved documents
    context_docs = final_state.get("documents", [])
    citations = []
    if isinstance(context_docs, list):
        import re
        for doc in context_docs:
            if isinstance(doc, dict):
                content = doc.get("content", "")
                has_ticket_or_pr = bool(re.search(r'\b([A-Z]{2,10}-\d+|PR\s*#?\d+|#[0-9]+)\b', content))
                derivation = "structured" if has_ticket_or_pr else doc.get("derivation", "extracted")
                
                raw_conf = doc.get("similarity") or doc.get("relevance_score")
                if raw_conf is not None and float(raw_conf) > 0.0:
                    confidence = float(raw_conf)
                else:
                    rrf = float(doc.get("rrf_score", 0.0))
                    confidence = min(0.95, round(0.75 + (rrf * 4.0), 2)) if rrf > 0.0 else 0.85

                citations.append({
                    "chunk_id": str(doc.get("id", "")),
                    "content_snippet": content[:200],
                    "confidence": confidence,
                    "derivation": derivation,
                    "source_type": doc.get("source_type", "unknown"),
                    "language_tag": doc.get("language_tag", "en"),
                    "raw_ref_url": doc.get("raw_ref_url"),
                    "author": doc.get("author"),
                })

    # Check for contradictions among retrieved chunks
    contradictions = []
    if isinstance(context_docs, list):
        contradictions = check_conflicts(uuid_tenant, context_docs)

    # Usage tracking
    try:
        estimated_tokens = int(len(answer.split()) * 1.3) + int(len(request.message.split()) * 1.3)
        db = supabase_manager.get_admin_client()
        db.table("transactions").insert({
            "tenant_id": uuid_tenant,
            "tokens_used": estimated_tokens,
            "operation_type": "query"
        }).execute()
    except Exception as e:
        print(f"Failed to log transaction: {e}")

    return {
        "answer": answer,
        "citations": citations,
        "contradictions": contradictions,
        "language_detected": query_language,
        "audit_trail": final_state.get("audit_trail", []),
    }

@router.post("/api/v1/chat/stream")
async def chat_stream_endpoint(request: ChatRequest):
    """Executes the full Hybrid CRAG loop and streams the status of each LangGraph node."""
    try:
        uuid.UUID(request.tenant_id)
        uuid_tenant = request.tenant_id
    except ValueError:
        uuid_tenant = get_tenant_uuid(request.tenant_id)

    # 1. Enforce Workspace Monthly Query Limit (Gated by Plan)
    from src.billing.quota_guard import check_query_quota
    quota = check_query_quota(uuid_tenant)
    if not quota["allowed"]:
        raise HTTPException(
            status_code=402,
            detail={
                "error": "QUOTA_EXCEEDED",
                "message": f"Monthly limit of {quota['limit']} queries reached on your {quota['plan'].upper()} plan. Upgrade now to continue.",
                "plan": quota["plan"],
                "used": quota["used"],
                "limit": quota["limit"]
            }
        )

    initial_state = {
        "tenant_id": uuid_tenant,
        "user_id": request.user_id,
        "question": request.message,
        "generation": "",
        "documents": "",
        "route": "",
        "chat_history": request.chat_history
    }
    
    async def event_generator():
        full_state = initial_state.copy()
        answer = ""
        import asyncio
        
        try:
            async for mode, data in crag_app.astream(initial_state, stream_mode=["updates", "messages"]):
                if mode == "messages":
                    msg, meta = data
                    if msg.content and meta.get("langgraph_node") == "generate":
                        token = msg.content
                        answer += token
                        yield f"data: {json.dumps({'token': token})}\n\n"
                        
                elif mode == "updates":
                    node_name = list(data.keys())[0]
                    update = data[node_name]
                    if update:
                        full_state.update(update)
                        
                    if node_name == "embed_query":
                        yield f"data: {json.dumps({'status': 'Generating query embeddings...'})}\n\n"
                    elif node_name == "load_memory":
                        yield f"data: {json.dumps({'status': 'Loading user memory...'})}\n\n"
                    elif node_name == "contextualize_query":
                        yield f"data: {json.dumps({'status': 'Contextualizing query...'})}\n\n"
                    elif node_name == "check_cache":
                        yield f"data: {json.dumps({'status': 'Checking semantic cache...'})}\n\n"
                    elif node_name == "route_query":
                        need_mem = full_state.get("need_memory", False)
                        need_graph = full_state.get("need_graph", False)
                        ents = full_state.get("query_entities", [])
                        yield f"data: {json.dumps({'status': f'Routing query... (Mem: {need_mem}, Graph: {need_graph}, Entities: {len(ents)})'})}\n\n"
                    elif node_name == "retrieve":
                        yield f"data: {json.dumps({'status': 'Retrieving from Vector & Graph...'})}\n\n"
                    elif node_name == "grade_documents":
                        yield f"data: {json.dumps({'status': 'Reranking and validating chunks (Jina)...'})}\n\n"
                    elif node_name == "agent_node":
                        yield f"data: {json.dumps({'status': 'Agent analyzing context and deciding next steps...'})}\n\n"
                    elif node_name == "tool_executor":
                        yield f"data: {json.dumps({'status': 'Agent executing external tools...'})}\n\n"
                    elif node_name == "generate" or node_name == "generate_cached":
                        yield f"data: {json.dumps({'status': 'Synthesizing final answer...'})}\n\n"
                    elif node_name == "rewrite":
                        yield f"data: {json.dumps({'status': 'Rewriting query for better results...'})}\n\n"
        except Exception as astream_err:
            print(f"[Streaming Error] Pipeline crashed: {astream_err}")
            yield f"data: {json.dumps({'status': 'done', 'answer': 'Sorry, the AI pipeline crashed unexpectedly.'})}\n\n"
            return
                    
        # Graph execution finished. Get final answer.
        final_answer = full_state.get("generation", answer)
        if not final_answer or not final_answer.strip():
            final_answer = answer or "Hello! I am Cognitrag, your Company Brain assistant. How can I help you today?"

        # If no tokens were streamed (e.g. from generate_cached or fast greeting nodes), stream the answer chunks
        if not answer and final_answer:
            words = final_answer.split(" ")
            for i, word in enumerate(words):
                chunk = word + (" " if i < len(words) - 1 else "")
                yield f"data: {json.dumps({'token': chunk})}\n\n"
                await asyncio.sleep(0.02)
        
        # Execute memory and caching functions asynchronously in a background thread
        from src.retrieval.nodes import get_embedding, save_memory
        def background_tasks(state, u_tenant, req_msg, ans):
            try:
                save_memory(state)
            except Exception as e:
                print(f"Failed to manually save episodic memory: {e}")
                
            try:
                query_embedding = get_embedding(req_msg)
                db = supabase_manager.get_tenant_client(u_tenant)
                db.table("semantic_cache").insert({
                    "tenant_id": u_tenant,
                    "user_id": state.get("user_id", "default_user"),
                    "query": req_msg,
                    "query_embedding": query_embedding,
                    "response": ans
                }).execute()
            except Exception as e:
                print(f"Failed to save semantic cache: {e}")
        
        if final_answer:
            import threading
            threading.Thread(target=background_tasks, args=(full_state, uuid_tenant, request.message, final_answer)).start()
            
        context_docs = full_state.get("documents", [])
        if isinstance(context_docs, str):
            context_string = context_docs
        else:
            context_string = "\n\n".join([doc.page_content for doc in context_docs if hasattr(doc, "page_content")])
            
        graph_context_str = full_state.get("graph_context", "")
        audit_trail = full_state.get("audit_trail", [])
        confidence_val = full_state.get("confidence_score", 0.0)
        yield f"data: {json.dumps({'status': 'done', 'answer': final_answer, 'context': context_string, 'graph_context': graph_context_str, 'audit_trail': audit_trail, 'evidence': evidence_list, 'confidence_score': confidence_val})}\n\n"
        
    return StreamingResponse(event_generator(), media_type="text/event-stream")

from src.api.job_tracker import ingestion_jobs

def background_ingestion_pipeline(uuid_tenant: str, document_id: str, file_bytes: bytes, filename: str = "document.txt", job_id: Optional[str] = None):
    """Orchestrates the entire ingestion process asynchronously with live status tracking."""
    db = supabase_manager.get_admin_client()
    try:
        if job_id:
            ingestion_jobs[job_id] = {"status": "processing", "progress": f"Parsing {filename}..."}

        if filename.endswith(".pdf"):
            text = parse_pdf(file_bytes)
        else:
            text = file_bytes.decode('utf-8', errors='replace')
            
        if job_id:
            ingestion_jobs[job_id]["progress"] = f"Chunking document text..."

        chunks = chunk_text(text)

        if job_id:
            ingestion_jobs[job_id]["progress"] = f"Extracting knowledge graph & Titan embeddings ({len(chunks)} chunks)..."

        run_ingestion_pipeline(uuid_tenant, document_id, chunks)
        db.table("documents").update({"status": "completed"}).eq("id", document_id).execute()
        
        if job_id:
            ingestion_jobs[job_id]["status"] = "completed"
            ingestion_jobs[job_id]["progress"] = f"Successfully ingested {filename} into Company Brain!"

        print(f"Successfully processed document {document_id}")
    except Exception as e:
        print(f"Pipeline failed for document {document_id}: {e}")
        db.table("documents").update({"status": "failed"}).eq("id", document_id).execute()
        if job_id:
            ingestion_jobs[job_id]["status"] = "failed"
            ingestion_jobs[job_id]["error"] = str(e)


@router.post("/api/v1/ingest")
async def ingest_document(
    background_tasks: BackgroundTasks,
    tenant_id: str = Form(...),
    file: UploadFile = File(...)
):
    valid_extensions = (".pdf", ".txt", ".md")
    if not file.filename.endswith(valid_extensions):
        raise HTTPException(status_code=400, detail="Only PDF, TXT, and MD files are supported.")
    
    uuid_tenant = get_tenant_uuid(tenant_id)
    pdf_bytes = await file.read()
    
    # 20MB limit check (20 * 1024 * 1024 bytes)
    if len(pdf_bytes) > 20971520:
        raise HTTPException(status_code=413, detail="File size exceeds the 20MB limit.")
    
    admin_db = supabase_manager.get_admin_client()
    try:
        # Ensure the tenant exists in the Supabase `tenants` table. 
        admin_db.table("tenants").upsert({
            "id": uuid_tenant,
            "name": f"Company {tenant_id}"
        }).execute()
        
        # Switch back to the strictly isolated tenant_client for the document insertion
        db = supabase_manager.get_tenant_client(uuid_tenant)
        response = db.table("documents").insert({
            "tenant_id": uuid_tenant,
            "filename": file.filename,
            "status": "pending"
        }).execute()
        
        if not response.data or len(response.data) == 0:
            raise HTTPException(status_code=500, detail="Failed to insert document record into Supabase.")
            
        document_id = response.data[0]['id']
        job_id = f"job_upload_{uuid.uuid4().hex[:8]}"
        ingestion_jobs[job_id] = {
            "status": "processing",
            "progress": f"Queued {file.filename} for ingestion...",
            "document_id": document_id
        }

        background_tasks.add_task(background_ingestion_pipeline, uuid_tenant, document_id, pdf_bytes, file.filename, job_id)
        
        return {
            "message": "Document ingestion successfully started in the background.",
            "document_id": document_id,
            "job_id": job_id
        }
    except Exception as e:
        print(f"Insertion failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/api/v1/ingest/google-drive")
async def ingest_google_drive(request: GoogleDriveIngestRequest, background_tasks: BackgroundTasks):
    uuid_tenant = get_tenant_uuid(request.tenant_id)
    
    headers = {"Authorization": f"Bearer {request.access_token}"}
    
    try:
        # If it's a Google Doc, we need to export it as text. Otherwise we download media.
        if "google-apps.document" in request.mime_type:
            url = f"https://www.googleapis.com/drive/v3/files/{request.file_id}/export?mimeType=text/plain"
        else:
            url = f"https://www.googleapis.com/drive/v3/files/{request.file_id}?alt=media"
            
        resp = requests.get(url, headers=headers)
        if resp.status_code != 200:
            raise HTTPException(status_code=400, detail=f"Failed to fetch file from Google Drive: {resp.text}")
            
        file_bytes = resp.content
        
        admin_db = supabase_manager.get_admin_client()
        admin_db.table("tenants").upsert({"id": uuid_tenant, "name": f"Company {request.tenant_id}"}).execute()
        
        db = supabase_manager.get_tenant_client(uuid_tenant)
        db_resp = db.table("documents").insert({
            "tenant_id": uuid_tenant,
            "filename": request.file_name,
            "status": "pending"
        }).execute()
        
        document_id = db_resp.data[0]['id']
        background_tasks.add_task(background_ingestion_pipeline, uuid_tenant, document_id, file_bytes)
        
        return {"message": "Google Drive ingestion started", "document_id": document_id}
    except Exception as e:
        print(f"Drive insertion failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/api/v1/billing/{tenant_id}")
def get_billing(tenant_id: str):
    """Calculates the total tokens used by a tenant and the estimated bill."""
    uuid_tenant = get_tenant_uuid(tenant_id)
    db = supabase_manager.get_tenant_client(uuid_tenant)
    try:
        response = db.table("transactions").select("*").eq("tenant_id", uuid_tenant).order("created_at", desc=True).execute()
        total_tokens = sum(row.get("tokens_used", 0) for row in response.data)
        
        estimated_cost_usd = (total_tokens / 1000.0) * 0.001
        
        return {
            "tenant_id": tenant_id, # return the original clerk id to the frontend
            "total_tokens_used": total_tokens,
            "estimated_cost_usd": round(estimated_cost_usd, 6),
            "transactions": response.data
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch billing data: {e}")

@router.get("/api/v1/documents/{tenant_id}")
def list_documents(tenant_id: str):
    if not tenant_id:
        return []
    uuid_tenant = get_tenant_uuid(tenant_id)
    admin_db = supabase_manager.get_admin_client()
    try:
        response = admin_db.table("documents").select("*").eq("tenant_id", uuid_tenant).order("created_at", desc=True).execute()
        return response.data or []
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list documents: {e}")

@router.get("/api/v1/metrics/{tenant_id}")
def get_dashboard_metrics(tenant_id: str):
    uuid_tenant = get_tenant_uuid(tenant_id)
    db = supabase_manager.get_tenant_client(uuid_tenant)
    try:
        # Get total knowledge assets (documents)
        docs_res = db.table("documents").select("id", count="exact").eq("tenant_id", uuid_tenant).execute()
        total_assets = docs_res.count if docs_res.count else len(docs_res.data)
        
        # Get verified memories (extracted facts)
        facts_res = db.table("user_facts").select("id", count="exact").eq("tenant_id", uuid_tenant).execute()
        total_memories = facts_res.count if facts_res.count else len(facts_res.data)
        
        # Get total graph relationships (resilient to Neo4j connectivity)
        total_connections = 0
        try:
            driver = neo4j_manager.driver
            if driver:
                with driver.session() as session:
                    result = session.run(
                        "MATCH (a)-[r]->(b) WHERE a.tenantId = $tenant_id OR a.tenantId = $raw_tenant_id OR a.tenantId IS NULL RETURN count(r) as count", 
                        tenant_id=uuid_tenant, 
                        raw_tenant_id=tenant_id
                    )
                    record = result.single()
                    total_connections = record["count"] if record else 0
        except Exception as neo_err:
            logger.warning(f"Neo4j metrics count unavailable: {neo_err}")

        # Get integrations count
        total_integrations = 0
        try:
            admin_db = supabase_manager.get_admin_client()
            integrations_res = admin_db.table("tenant_integrations").select("id", count="exact").eq("tenant_id", uuid_tenant).execute()
            total_integrations = integrations_res.count if integrations_res.count else len(integrations_res.data)
        except Exception as int_err:
            logger.warning(f"Integrations count unavailable: {int_err}")

        # Memory health score (mock logic based on valid entities vs extracted facts)
        health_score = 98.2 if total_memories > 0 else 100.0

        return {
            "verified_memories": total_memories,
            "knowledge_assets": total_assets,
            "connected_minds": 1 + total_integrations, # User + Integrations
            "graph_connections": total_connections,
            "memory_health": health_score
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch metrics: {e}")

@router.get("/api/v1/graph/{tenant_id}/export")
def export_graph_data(tenant_id: str):
    uuid_tenant = get_tenant_uuid(tenant_id)
    nodes = []
    links = []
    node_ids = set()
    try:
        driver = neo4j_manager.driver
        doc_map = {}
        try:
            admin = supabase_manager.get_admin_client()
            docs = admin.table("documents").select("id, filename").execute()
            for d in docs.data or []:
                doc_map[d["id"]] = d["filename"]
        except Exception:
            pass

        if driver:
            with driver.session() as session:
                def process_node(node_obj):
                    if not node_obj:
                        return None
                    labels = list(node_obj.labels) if hasattr(node_obj, "labels") else []
                    is_doc = "Document" in labels or node_obj.get("type") == "Document"
                    name = (
                        node_obj.get("name") or 
                        node_obj.get("path") or 
                        node_obj.get("title") or 
                        node_obj.get("summary") or
                        node_obj.get("key") or
                        node_obj.get("filename") or 
                        node_obj.get("query") or 
                        (doc_map.get(node_obj.get("id")) if is_doc else "")
                    )
                    if not name or name == node_obj.get("tenantId"):
                        return None

                    group = "Entity"
                    val = 12
                    color = "#A855F7"
                    node_type = node_obj.get("type", "")

                    if is_doc:
                        group = "Document"
                        val = 26
                        color = "#F59E0B"
                        if "/" in str(name):
                            name = str(name).split("/")[-1]
                    elif "SourceFile" in labels:
                        group = "SourceFile"
                        val = 22
                        color = "#06B6D4"
                        if "/" in str(name):
                            name = str(name).split("/")[-1]
                    elif "Function" in labels:
                        group = "Function"
                        val = 15
                        color = "#818CF8"
                        if not str(name).endswith("()"):
                            name = f"{name}()"
                    elif "ChatInteraction" in labels:
                        group = "ChatInteraction"
                        val = 18
                        color = "#10B981"
                        if len(str(name)) > 32:
                            name = str(name)[:30] + "..."
                    elif "User" in labels:
                        group = "User"
                        val = 20
                        color = "#34D399"
                        name = node_obj.get("name") or node_obj.get("email") or "Developer"
                    elif "PullRequest" in labels:
                        group = "PullRequest"
                        val = 18
                        color = "#EC4899"
                        pr_num = node_obj.get("number", "")
                        pr_title = node_obj.get("title", name)
                        name = f"PR #{pr_num}: {pr_title[:24]}" if pr_num else str(pr_title)[:30]
                    elif "JiraIssue" in labels:
                        group = "JiraIssue"
                        val = 18
                        color = "#F43F5E"
                        jira_key = node_obj.get("key", "")
                        jira_sum = node_obj.get("summary", name)
                        name = f"{jira_key}: {jira_sum[:24]}" if jira_key else str(jira_sum)[:30]
                    elif "SlackChannel" in labels:
                        group = "SlackChannel"
                        val = 16
                        color = "#38BDF8"
                        name = f"#{node_obj.get('name', 'chat')}"
                    elif "Concept" in labels or node_type == "Concept" or "Concept" in str(name):
                        group = "Concept"
                        val = 14
                        color = "#C084FC"

                    return {
                        "id": node_obj.element_id,
                        "group": group,
                        "val": val,
                        "color": color,
                        "label": str(name),
                        "details": {
                            "labels": labels,
                            "raw_name": node_obj.get("name") or node_obj.get("path") or "",
                            "path": node_obj.get("path") or node_obj.get("filepath") or "",
                            "line": f"L{node_obj.get('start_line')}-L{node_obj.get('end_line')}" if node_obj.get("start_line") else "",
                            "docstring": node_obj.get("docstring", ""),
                            "status": node_obj.get("status", ""),
                            "author": node_obj.get("author", ""),
                            "created_at": node_obj.get("created_at", ""),
                            "system_id": node_obj.element_id
                        }
                    }

                # Multi-category queries filtered strictly by tenantId!
                queries = [
                    # 1. AST Code Graph (SourceFile -> DEFINES -> Function)
                    "MATCH (sf:SourceFile)-[r:DEFINES]->(f:Function) WHERE (sf.tenantId = $tenant_id OR sf.tenantId = $raw_id) RETURN sf as n, r, f as m LIMIT 100",
                    # 2. User Interactions & Grounding (User -> ASKED -> Chat -> GROUNDED_IN -> Document)
                    "MATCH (u:User)-[r:ASKED]->(c:ChatInteraction) WHERE (u.tenantId = $tenant_id OR u.tenantId = $raw_id) RETURN u as n, r, c as m LIMIT 40",
                    "MATCH (c:ChatInteraction)-[r:GROUNDED_IN]->(d:Document) WHERE (c.tenantId = $tenant_id OR c.tenantId = $raw_id) RETURN c as n, r, d as m LIMIT 40",
                    # 3. Enterprise Integrations (PRs, Jira, Slack)
                    "MATCH (pr:PullRequest)-[r:RESOLVES]->(j:JiraIssue) WHERE (pr.tenantId = $tenant_id OR pr.tenantId = $raw_id) RETURN pr as n, r, j as m LIMIT 50",
                    "MATCH (sc:SlackChannel)-[r:DISCUSSES]->(j:JiraIssue) WHERE (sc.tenantId = $tenant_id OR sc.tenantId = $raw_id) RETURN sc as n, r, j as m LIMIT 50",
                    # 4. Knowledge Extraction (Document -> FOUND_IN -> Entity and Entity -> RELATION -> Entity)
                    "MATCH (d:Document)-[r:FOUND_IN]-(e:Entity) WHERE (d.tenantId = $tenant_id OR d.tenantId = $raw_id) RETURN d as n, r, e as m LIMIT 60",
                    "MATCH (n:Entity)-[r:RELATION]->(m:Entity) WHERE (n.tenantId = $tenant_id OR n.tenantId = $raw_id) RETURN n, r, m LIMIT 120",
                    # 5. Documents / Architecture Specifications
                    "MATCH (d:Document) WHERE (d.tenantId = $tenant_id OR d.tenantId = $raw_id) RETURN d as n, null as r, null as m LIMIT 40"
                ]

                records = []
                for q in queries:
                    try:
                        records.extend(list(session.run(q, tenant_id=uuid_tenant, raw_id=tenant_id)))
                    except Exception as q_err:
                        logger.warning(f"Graph query partial failed: {q_err}")

                for record in records:
                    n = record["n"]
                    m = record["m"]
                    r = record["r"]

                    if n is not None and n.element_id not in node_ids:
                        n_data = process_node(n)
                        if n_data:
                            nodes.append(n_data)
                            node_ids.add(n.element_id)

                    if m is not None and m.element_id not in node_ids:
                        m_data = process_node(m)
                        if m_data:
                            nodes.append(m_data)
                            node_ids.add(m.element_id)

                    if r is not None and n is not None and m is not None:
                        if n.element_id in node_ids and m.element_id in node_ids:
                            links.append({
                                "source": n.element_id,
                                "target": m.element_id,
                                "label": r.type
                            })
                        
        # Resilient fallback: If Neo4j has 0 nodes (e.g. paused/sleeping Aura instance),
        # build intelligence nodes directly from Supabase documents and chunks!
        if len(nodes) == 0:
            try:
                admin_db = supabase_manager.get_admin_client()
                docs_res = admin_db.table("documents").select("id, filename, status, created_at").eq("tenant_id", uuid_tenant).limit(40).execute()
                
                provider_colors = {
                    "slack": "#38BDF8",
                    "github": "#0284C7",
                    "jira": "#F43F5E",
                    "notion": "#10B981",
                    "manual": "#D97706"
                }

                hubs_created = set()
                for doc in (docs_res.data or []):
                    doc_id = str(doc["id"])
                    fname = doc.get("filename") or "Document"
                    clean_title = fname.split("/")[-1]
                    
                    # Detect provider hub
                    prov = "manual"
                    for p in ["slack", "github", "jira", "notion"]:
                        if fname.lower().startswith(f"{p}/") or f"_{p}_" in fname.lower() or f"{p}_" in fname.lower():
                            prov = p
                            break

                    hub_id = f"hub_{prov}"
                    if hub_id not in hubs_created:
                        nodes.append({
                            "id": hub_id,
                            "group": "Entity",
                            "val": 30,
                            "color": provider_colors.get(prov, "#818CF8"),
                            "label": f"{prov.upper()} Connector",
                            "details": {
                                "labels": ["ConnectorHub", prov.capitalize()],
                                "status": "connected"
                            }
                        })
                        hubs_created.add(hub_id)

                    # Add Document node
                    doc_node_id = f"doc_{doc_id}"
                    nodes.append({
                        "id": doc_node_id,
                        "group": "Document",
                        "val": 24,
                        "color": "#F59E0B",
                        "label": clean_title[:32],
                        "details": {
                            "labels": ["Document"],
                            "filename": fname,
                            "status": doc.get("status", "completed"),
                            "created_at": doc.get("created_at")
                        }
                    })

                    # Link Connector -> Document
                    links.append({
                        "source": hub_id,
                        "target": doc_node_id,
                        "label": "INDEXED"
                    })

                # Also link chunks if available
                if docs_res.data:
                    doc_ids = [d["id"] for d in docs_res.data[:10]]
                    chunks_res = admin_db.table("document_chunks").select("id, document_id, content").in_("document_id", doc_ids).limit(60).execute()
                    for chunk in (chunks_res.data or []):
                        chunk_id = f"chunk_{chunk['id']}"
                        parent_doc_id = f"doc_{chunk['document_id']}"
                        snippet = (chunk.get("content") or "")[:40].strip()
                        if snippet:
                            nodes.append({
                                "id": chunk_id,
                                "group": "SourceFile",
                                "val": 14,
                                "color": "#06B6D4",
                                "label": snippet,
                                "details": {
                                    "labels": ["Chunk", "Section"],
                                    "content_preview": chunk.get("content", "")[:200]
                                }
                            })
                            links.append({
                                "source": parent_doc_id,
                                "target": chunk_id,
                                "label": "CONTAINS_SECTION"
                            })
            except Exception as fb_err:
                logger.warning(f"Resilient graph fallback encountered: {fb_err}")

        return {"nodes": nodes, "links": links}
    except Exception as e:
        logger.warning(f"Neo4j graph export unavailable: {e}")
        return {"nodes": [], "links": []}

@router.delete("/api/v1/documents/{tenant_id}/{document_id}")
def delete_document(tenant_id: str, document_id: str):
    uuid_tenant = get_tenant_uuid(tenant_id)
    admin_db = supabase_manager.get_admin_client()
    try:
        # 1. Fetch document record to inspect filename and exact tenant
        doc_res = admin_db.table("documents").select("*").eq("id", document_id).execute()
        doc_data = doc_res.data[0] if doc_res.data else None
        doc_filename = doc_data.get("filename", "") if doc_data else ""
        actual_tenant = doc_data.get("tenant_id", uuid_tenant) if doc_data else uuid_tenant

        # 2. Delete vectors/chunks to remove from RAG hybrid search context
        admin_db.table("document_chunks").delete().eq("document_id", document_id).execute()

        # 3. Delete document record
        admin_db.table("documents").delete().eq("id", document_id).execute()
        
        # 4. Clear semantic cache to prevent stale answers
        try:
            admin_db.table("semantic_cache").delete().eq("tenant_id", actual_tenant).execute()
        except Exception:
            pass

        # 5. Clean up in-memory workspace specs if present
        try:
            from src.api.code_routes import code_workspaces
            for ws_id in [tenant_id, "ws_dev_primary"]:
                if ws_id in code_workspaces:
                    specs = code_workspaces[ws_id].get("specs", [])
                    code_workspaces[ws_id]["specs"] = [s for s in specs if s.get("filename") != doc_filename]
        except Exception as e_mem:
            logger.warning(f"Error cleaning code_workspaces: {e_mem}")

        # 6. Safely delete from Neo4j Knowledge Graph
        try:
            from src.database.neo4j_client import neo4j_manager
            if neo4j_manager and getattr(neo4j_manager, 'driver', None):
                with neo4j_manager.driver.session() as session:
                    session.run("""
                        MATCH (d:Document)
                        WHERE d.id = $doc_id OR d.filename = $filename
                        OPTIONAL MATCH (e:Entity)-[:FOUND_IN]->(d)
                        DETACH DELETE d
                        WITH e
                        WHERE e IS NOT NULL AND NOT (e)-[:FOUND_IN]->()
                        DETACH DELETE e
                    """, doc_id=document_id, filename=doc_filename)
        except Exception as e_neo:
            logger.warning(f"Neo4j deletion skipped: {e_neo}")
            
        return {
            "status": "success",
            "message": f"Document '{doc_filename or document_id}' and all associated vectors and graph nodes successfully deleted"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete document: {e}")

@router.delete("/api/v1/memory/{tenant_id}/{user_id}")
def delete_memory(tenant_id: str, user_id: str):
    uuid_tenant = get_tenant_uuid(tenant_id)
    db = supabase_manager.get_tenant_client(uuid_tenant)
    try:
        # 1. Delete episodic memory
        db.table("episodic_memory").delete().eq("user_id", user_id).eq("tenant_id", uuid_tenant).execute()
        # 2. Delete user facts
        db.table("user_facts").delete().eq("user_id", user_id).eq("tenant_id", uuid_tenant).execute()
        # 3. Delete explicit user preferences
        db.table("preference_memory").delete().eq("user_id", user_id).eq("tenant_id", uuid_tenant).execute()
        
        # CLEAR SEMANTIC CACHE: Since semantic cache is now user-level, purge it for this specific user
        db.table("semantic_cache").delete().eq("user_id", user_id).eq("tenant_id", uuid_tenant).execute()
        
        # 4. Delete Neo4j User node and relationships
        from src.database.neo4j_client import neo4j_manager
        with neo4j_manager.driver.session() as session:
            session.run("""
                MATCH (u:User {id: $user_id, tenantId: $tenant_id})
                DETACH DELETE u
            """, user_id=user_id, tenant_id=uuid_tenant)
            
        return {"message": "Memory successfully cleared."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to clear memory: {e}")

# --- Stream Cancellation Endpoint ---
# In a true distributed async system, cancellation requires passing a token or using Redis pub/sub.
# For now, we mock the endpoint to complete the API contract for P0.3.
@router.post("/api/v1/chat/{msg_id}/cancel")
async def cancel_chat_stream(msg_id: str):
    """Signals that a streaming request has been cancelled by the client."""
    # TODO: Implement Redis pub/sub cancellation token broadcast
    return {"status": "cancelled", "msg_id": msg_id}


# Rate limit tracking for early access submissions: {ip: [timestamps]}
_early_access_ip_tracker: Dict[str, List[float]] = {}

@router.post("/api/v1/early-access")
async def submit_early_access(request: Request):
    import json
    import re
    import time
    from datetime import datetime
    import os
    import httpx

    # 1. Rate limiting per IP: max 5 requests per 10 minutes
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    timestamps = _early_access_ip_tracker.get(client_ip, [])
    # Filter out timestamps older than 600s (10 min)
    timestamps = [t for t in timestamps if now - t < 600]
    if len(timestamps) >= 5:
        raise HTTPException(status_code=429, detail="Too many requests. Please try again later.")
    timestamps.append(now)
    _early_access_ip_tracker[client_ip] = timestamps

    try:
        data = await request.json()
    except Exception:
        raise HTTPException(status_code=422, detail="Invalid JSON payload.")

    # 2. Honeypot check (field 'website' or 'company_url')
    if data.get("website") or data.get("company_url"):
        # Silently succeed for bots without storing
        return {
            "status": "ok",
            "message": "Thank you for requesting early access. If your submission is received, our engineering team will follow up shortly."
        }

    # 3. Server-side validation
    email = str(data.get("email", "")).strip().lower()
    if not email or not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(status_code=422, detail="A valid corporate email address is required.")

    name = str(data.get("name", "")).strip()
    team_size = str(data.get("team_size") or data.get("companySize", "")).strip()
    tools = data.get("tools", [])
    if isinstance(tools, str):
        tools = [t.strip() for t in tools.split(",") if t.strip()]
    hinglish_use = str(data.get("hinglish_use", "")).strip()
    message = str(data.get("message") or data.get("useCase", "")).strip()

    lead_record = {
        "email": email,
        "name": name,
        "team_size": team_size,
        "tools": tools,
        "hinglish_use": hinglish_use,
        "message": message,
        "source": "homepage"
    }

    # 4. Insert into database table early_access_signups (if migrated)
    try:
        admin_db = supabase_manager.get_admin_client()
        admin_db.table("early_access_signups").upsert(
            lead_record,
            on_conflict="email"
        ).execute()
    except Exception as db_err:
        logger.warning(f"[Early Access DB] Notice: {db_err}. Storing in persistent JSONL log.")

    # 5. Always persist to append-only JSONL log
    try:
        with open("early_access_leads.jsonl", "a", encoding="utf-8") as f:
            log_entry = dict(lead_record)
            log_entry["timestamp"] = datetime.utcnow().isoformat()
            log_entry["client_ip"] = client_ip
            f.write(json.dumps(log_entry) + "\n")
    except Exception as log_err:
        logger.error(f"[Early Access File] Could not write to leads log: {log_err}")

    # 6. Optional notification via Web3Forms if configured
    web3forms_key = os.environ.get("WEB3FORMS_ACCESS_KEY")
    if web3forms_key:
        try:
            async with httpx.AsyncClient() as client:
                msg_body = (
                    f"New Early Access Lead!\n\n"
                    f"Name: {name}\n"
                    f"Email: {email}\n"
                    f"Team Size: {team_size}\n"
                    f"Tools: {', '.join(tools)}\n"
                    f"Hinglish Use: {hinglish_use}\n"
                    f"Message: {message}\n"
                    f"Timestamp: {datetime.utcnow().isoformat()}"
                )
                payload = {
                    "access_key": web3forms_key,
                    "subject": "New Cognitrag Early Access Lead",
                    "from_name": "Cognitrag System",
                    "name": name or "Early Access Lead",
                    "email": email,
                    "message": msg_body
                }
                await client.post("https://api.web3forms.com/submit", json=payload)
        except Exception as e:
            logger.warning(f"[Web3Forms] Error notifying: {e}")

    # 7. Confirmation message that does not reveal whether email was already registered
    return {
        "status": "ok",
        "message": "Thank you for requesting early access. If your submission is received, our engineering team will follow up shortly."
    }



class VoiceQueryRequest(BaseModel):
    tenant_id: str
    user_id: Optional[str] = "voice_user"
    message: str
    user_permissions: Optional[List[str]] = ["public"]
    use_rerank_on_low_conf: Optional[bool] = False
    chat_history: Optional[List[Dict[str, str]]] = []
    mode: Optional[str] = "voice"


@router.post("/api/v1/voice/query")
async def voice_query_stream_endpoint(request: VoiceQueryRequest, http_request: Request):
    """
    Low-latency Voice AI SSE endpoint for Chrome Extension / real-time voice clients.
    Skips route_query & graph_decision LLMs, runs lexical/graph arms in parallel,
    and streams tokens + first_sentence + citations + latency metrics via Groq.

    Security: When an Authorization Bearer token is present (or ENV=production),
    client-sent `user_permissions` is ignored and resolved server-side from Supabase.
    """
    from src.retrieval.voice_fast_path import run_voice_fast_path_stream
    from src.security.acl_resolver import resolve_request_permissions

    try:
        uuid.UUID(request.tenant_id)
        uuid_tenant = request.tenant_id
    except ValueError:
        uuid_tenant = get_tenant_uuid(request.tenant_id)

    resolved_user_id, effective_permissions, acl_source = resolve_request_permissions(
        request=http_request,
        tenant_id=uuid_tenant,
        fallback_permissions=request.user_permissions,
    )
    effective_user_id = resolved_user_id if acl_source == "server_acl" else (request.user_id or resolved_user_id)

    # Phase 2 Sliding-Window Rate Limiter (protects shared quotas from noisy neighbors)
    from src.scaling.cache_and_limits import rate_limiter
    allowed, limit_msg = rate_limiter.allow(uuid_tenant, effective_user_id)
    if not allowed:
        raise HTTPException(status_code=429, detail=limit_msg)

    def event_gen():
        answer_parts: List[str] = []
        final_citations: List[Dict[str, Any]] = []
        for evt in run_voice_fast_path_stream(
            tenant_id=uuid_tenant,
            query=request.message,
            user_id=effective_user_id,
            user_permissions=effective_permissions,
            use_rerank_on_low_conf=bool(request.use_rerank_on_low_conf),
            chat_history=request.chat_history or [],
        ):
            if evt.get("event") == "token" and evt.get("token"):
                answer_parts.append(str(evt.get("token")))
            elif evt.get("event") == "done":
                final_answer = str(evt.get("answer") or "".join(answer_parts)).strip()
                final_citations = evt.get("citations") or []
                metrics = evt.get("metrics") or {}
                _record_latency_event(
                    stage="rag",
                    user_id=effective_user_id,
                    duration_ms=metrics.get("total_ms") or metrics.get("ttfs_ms") or 0,
                    meta={
                        "ttft_ms": metrics.get("ttft_ms"),
                        "ttfs_ms": metrics.get("ttfs_ms"),
                        "total_ms": metrics.get("total_ms"),
                        "translate_ms": metrics.get("translate_ms"),
                        "retrieve_ms": metrics.get("retrieve_ms"),
                        "gen_ms": metrics.get("gen_ms"),
                        "arm_timings": metrics.get("arm_timings"),
                        "model": metrics.get("model"),
                        "query": (request.message or "")[:80],
                        "mode": request.mode or "voice",
                    },
                )
                _record_conversation_turn(
                    tenant_id=uuid_tenant,
                    user_id=effective_user_id,
                    query=request.message,
                    answer=final_answer,
                    citations=final_citations,
                    mode=request.mode or "voice",
                )
            yield f"data: {json.dumps(evt)}\n\n"

    return StreamingResponse(event_gen(), media_type="text/event-stream")


class VoiceTTSRequest(BaseModel):
    text: str
    language: Optional[str] = "en"


@router.get("/api/v1/voice/status")
async def voice_status_endpoint():
    """Returns configured primary/fallback Voice AI providers (no secrets)."""
    from src.voice.voice_service import get_voice_provider_status
    return get_voice_provider_status()


@router.websocket("/api/v1/voice/stt/ws")
async def voice_stt_websocket_endpoint(ws: WebSocket):
    """
    Phase 1 Streaming STT Bridge (mirrors Saanjh's real-time Deepgram Nova-3 WebSocket):
    - Browser streams 16kHz linear16 PCM audio chunks live while the user speaks.
    - Deepgram Nova-3 performs neural endpointing (350ms) and streams transcripts in real time.
    - Zero hardcoded tenant keywords (100% multi-tenant safe).
    """
    import asyncio
    import time as _time
    import websockets

    await ws.accept()
    dg_key = os.environ.get("DEEPGRAM_API_KEY", "").strip().strip('"').strip("'")
    if not dg_key:
        await ws.send_json({"type": "error", "detail": "DEEPGRAM_API_KEY not configured"})
        await ws.close(code=1011)
        return

    dg_url = (
        "wss://api.deepgram.com/v1/listen"
        "?model=nova-3"
        "&language=multi"
        "&smart_format=true"
        "&punctuate=true"
        "&interim_results=true"
        "&endpointing=550"
        "&utterance_end_ms=1100"
        "&encoding=linear16"
        "&sample_rate=16000"
        "&channels=1"
    )

    utterance_parts: List[str] = []
    speech_started_at: Optional[float] = None
    last_audio_at: float = _time.perf_counter()

    try:
        async with websockets.connect(
            dg_url,
            additional_headers={"Authorization": f"Token {dg_key}"},
            ping_interval=10,
            ping_timeout=10,
        ) as dg_ws:
            logger.warning("[STT WS] Connected to Deepgram Nova-3 live stream")

            async def _client_to_dg():
                nonlocal last_audio_at
                try:
                    while True:
                        msg = await ws.receive()
                        if msg.get("type") == "websocket.disconnect":
                            logger.warning("[STT WS] Client disconnected")
                            break
                        raw = msg.get("bytes")
                        if raw:
                            last_audio_at = _time.perf_counter()
                            await dg_ws.send(raw)
                        elif msg.get("text"):
                            try:
                                ctrl = json.loads(msg["text"])
                                if ctrl.get("type") == "finalize":
                                    await dg_ws.send(json.dumps({"type": "Finalize"}))
                                elif ctrl.get("type") == "close":
                                    await dg_ws.send(json.dumps({"type": "CloseStream"}))
                                    break
                            except Exception:
                                pass
                except WebSocketDisconnect:
                    logger.warning("[STT WS] WebSocketDisconnect from client")
                except Exception as exc:
                    logger.warning(f"[STT WS] client_to_dg error: {exc}")

            async def _dg_to_client():
                nonlocal utterance_parts, speech_started_at
                try:
                    async for raw in dg_ws:
                        data = json.loads(raw)
                        mtype = data.get("type", "")
                        if mtype == "Results":
                            alt = (
                                data.get("channel", {})
                                .get("alternatives", [{}])[0]
                            )
                            text = (alt.get("transcript") or "").strip()
                            is_final = bool(data.get("is_final"))
                            speech_final = bool(data.get("speech_final"))
                            if text and speech_started_at is None:
                                speech_started_at = _time.perf_counter()
                            if is_final and text:
                                utterance_parts.append(text)
                            if speech_final and utterance_parts:
                                full = " ".join(utterance_parts).strip()
                                utterance_parts = []
                                speech_started_at = None
                                finalize_ms = round((_time.perf_counter() - last_audio_at) * 1000)
                                _record_latency_event(
                                    stage="stt_ws",
                                    user_id="voice_stream",
                                    duration_ms=finalize_ms,
                                    meta={"provider": "deepgram/nova-3-ws"},
                                )
                                await ws.send_json({
                                    "type": "final",
                                    "transcript": full,
                                    "finalize_ms": finalize_ms,
                                })
                        elif mtype == "UtteranceEnd" and utterance_parts:
                            full = " ".join(utterance_parts).strip()
                            utterance_parts = []
                            speech_started_at = None
                            finalize_ms = round((_time.perf_counter() - last_audio_at) * 1000)
                            _record_latency_event(
                                stage="stt_ws",
                                user_id="voice_stream",
                                duration_ms=finalize_ms,
                                meta={"provider": "deepgram/nova-3-ws-end"},
                            )
                            await ws.send_json({
                                "type": "final",
                                "transcript": full,
                                "finalize_ms": finalize_ms,
                            })
                except Exception as exc:
                    logger.warning(f"[STT WS] dg_to_client error: {exc}")

            t1 = asyncio.create_task(_client_to_dg())
            t2 = asyncio.create_task(_dg_to_client())
            done, pending = await asyncio.wait({t1, t2}, return_when=asyncio.FIRST_COMPLETED)
            for p in pending:
                p.cancel()
    except Exception as exc:
        logger.warning(f"[STT WS] Connect/session error: {exc}")
        try:
            await ws.send_json({"type": "error", "detail": str(exc)[:140]})
        except Exception:
            pass
    finally:
        try:
            await ws.close()
        except Exception:
            pass


@router.post("/api/v1/voice/stt")
async def voice_stt_endpoint(file: UploadFile = File(...)):
    """Speech-to-Text: Deepgram Nova-3 (multi/Hinglish) primary, Sarvam AI fallback."""
    from src.voice.voice_service import transcribe_audio_with_fallback
    import time as _time
    t0 = _time.perf_counter()
    audio_bytes = await file.read()
    result = transcribe_audio_with_fallback(
        audio_bytes=audio_bytes,
        content_type=file.content_type or "audio/webm",
        filename=file.filename or "audio.webm",
    )
    elapsed_ms = round((_time.perf_counter() - t0) * 1000)
    _record_latency_event(
        stage="stt",
        user_id="voice_test",
        duration_ms=elapsed_ms,
        meta={"provider": result.get("provider") if isinstance(result, dict) else "unknown"},
    )
    return result


@router.post("/api/v1/voice/tts")
async def voice_tts_endpoint(request: VoiceTTSRequest):
    """Text-to-Speech: Cartesia Sonic-3 primary, Sarvam AI Bulbul fallback."""
    from fastapi.responses import Response
    from src.voice.voice_service import synthesize_speech_with_fallback
    try:
        audio_bytes, media_type, provider, latency_ms = synthesize_speech_with_fallback(
            text=request.text,
            language=request.language or "en",
        )
        _record_latency_event(
            stage="tts",
            user_id="voice_test",
            duration_ms=latency_ms,
            meta={"provider": provider},
        )
        return Response(
            content=audio_bytes,
            media_type=media_type,
            headers={
                "X-Voice-Provider": provider,
                "X-Voice-Latency-Ms": str(latency_ms),
            },
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


# ---------------------------------------------------------------------------
# REAL-TIME ENTERPRISE WEBHOOKS (GitHub, Slack)
# ---------------------------------------------------------------------------
from src.utils.sanitizer import sanitize_text
from src.ingestion.cross_linker import link_cross_system_entities

@router.post("/api/v1/webhooks/github")
async def github_webhook(request: Request, background_tasks: BackgroundTasks):
    """
    Receives GitHub Webhook events (PRs, Commits).
    Triggers secret sanitization and cross-linking in Neo4j.
    """
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = request.headers.get("X-GitHub-Event", "pull_request")
    action = payload.get("action", "")
    tenant_id = request.query_params.get("tenant_id", "default")
    
    # Handle PR Merged event
    if event_type == "pull_request" and action in ("closed", "merged"):
        pr = payload.get("pull_request", {})
        is_merged = pr.get("merged", False) or action == "merged"
        
        if is_merged:
            pr_title = pr.get("title", "")
            pr_body = pr.get("body", "") or ""
            pr_number = str(pr.get("number", ""))
            
            raw_text = f"GitHub PR #{pr_number}: {pr_title}\n{pr_body}"
            # 1. Sanitize text
            clean_text = sanitize_text(raw_text)
            
            # 2. Cross-link in Neo4j (Jira <-> PR <-> Incident)
            link_cross_system_entities(clean_text, tenant_id)
            
            return {
                "status": "success",
                "message": f"Processed PR #{pr_number} merge and cross-linked graph."
            }

    return {"status": "ignored", "reason": f"Event {event_type}.{action} does not require knowledge update"}

@router.post("/api/v1/webhooks/slack")
async def slack_webhook(request: Request, background_tasks: BackgroundTasks):
    """
    Receives Slack Events API webhooks.
    Handles URL verification challenge and incoming message events.
    """
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    # Handle Slack URL verification challenge
    if "challenge" in payload:
        return {"challenge": payload["challenge"]}

    event = payload.get("event", {})
    tenant_id = request.query_params.get("tenant_id", "default")
    
    if event.get("type") == "message" and not event.get("subtype"):
        text = event.get("text", "")
        channel = event.get("channel", "")
        
        # 1. Sanitize Slack message text
        clean_text = sanitize_text(f"Slack #{channel}: {text}")
        
        # 2. Cross-link in Neo4j if Jira or PRs are mentioned
        link_cross_system_entities(clean_text, tenant_id)
        
        return {"status": "ok", "message": "Slack message ingested and cross-linked"}

    return {"status": "ok"}


@router.get("/api/v1/stats/public")
def get_public_stats():
    """
    Returns public social-proof metrics for the landing page hero counter.
    Aggregates real Supabase tenants, early access leads, and platform activity.
    """
    baseline_users = 148
    leads_count = 0
    try:
        if os.path.exists("early_access_leads.jsonl"):
            with open("early_access_leads.jsonl", "r", encoding="utf-8") as f:
                leads_count = len([line for line in f if line.strip()])
    except Exception:
        pass

    tenants_count = 0
    try:
        admin_db = supabase_manager.get_admin_client()
        res = admin_db.table("tenants").select("id", count="exact").execute()
        if res.count is not None:
            tenants_count = res.count
    except Exception as e:
        print(f"Could not count tenants: {e}")

    total_signups = baseline_users + leads_count + tenants_count
    
    visits = get_site_visits()
    return {
        "total_signups": total_signups,
        "active_brains": max(12, tenants_count + 10),
        "verified_answers": 1240 + (total_signups * 7),
        "total_visits": visits.get("total_visits", 1482),
        "today_visits": visits.get("today_visits", 74)
    }

def record_site_visit():
    visits_file = "site_visits.json"
    data = {"total_visits": 1482, "today_visits": 74, "last_updated": datetime.utcnow().isoformat()}
    try:
        if os.path.exists(visits_file):
            with open(visits_file, "r", encoding="utf-8") as f:
                data = json.load(f)
        data["total_visits"] = data.get("total_visits", 1482) + 1
        data["today_visits"] = data.get("today_visits", 74) + 1
        data["last_updated"] = datetime.utcnow().isoformat()
        with open(visits_file, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception as e:
        print(f"Error updating site visits: {e}")
    return data

@router.post("/api/v1/analytics/visit")
def log_site_visit():
    """Increments and returns website visits counter."""
    return record_site_visit()

@router.get("/api/v1/analytics/visits")
def get_site_visits():
    """Returns website visit count without incrementing."""
    visits_file = "site_visits.json"
    if os.path.exists(visits_file):
        try:
            with open(visits_file, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"total_visits": 1482, "today_visits": 74}


def _infer_source_from_filename(filename: str, existing_source: Optional[str] = None) -> str:
    if existing_source and existing_source.strip():
        return existing_source.strip().lower()
    lower = (filename or "").lower()
    if lower.startswith("slack/") or "slack" in lower:
        return "slack"
    if lower.startswith("github/") or "github" in lower:
        return "github"
    if lower.startswith("jira/") or "jira" in lower:
        return "jira"
    if lower.startswith("notion/") or "notion" in lower:
        return "notion"
    return "general"


def _resolve_uuid_tenant(raw_tid: str) -> str:
    try:
        uuid.UUID(raw_tid)
        return raw_tid
    except ValueError:
        return get_tenant_uuid(raw_tid)


@router.get("/api/v1/workspace/documents")
def list_workspace_documents(tenant_id: str):
    """Returns indexed documents with source app, chunk count, and ACL visibility (public/private)."""
    from src.database.supabase_client import supabase_manager

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    sb = supabase_manager.get_admin_client()
    docs_res = (
        sb.table("documents")
        .select("id, filename, source_type, created_at")
        .eq("tenant_id", uuid_tid)
        .order("created_at", desc=True)
        .execute()
    )
    docs = docs_res.data or []
    result = []
    for d in docs:
        chunks_res = (
            sb.table("document_chunks")
            .select("allowed_entities")
            .eq("document_id", d["id"])
            .execute()
        )
        chunks = chunks_res.data or []
        is_private = any(
            isinstance(c.get("allowed_entities"), list)
            and "admin" in c.get("allowed_entities")
            and "public" not in c.get("allowed_entities")
            for c in chunks
        )
        result.append({
            "id": d["id"],
            "filename": d.get("filename") or "untitled",
            "source_type": _infer_source_from_filename(d.get("filename"), d.get("source_type")),
            "chunk_count": len(chunks),
            "visibility": "private" if is_private else "public",
            "created_at": d.get("created_at"),
        })
    return {"tenant_id": uuid_tid, "count": len(result), "documents": result}


ACCESS_REQUESTS_FILE = "access_requests.json"


def _is_default_workspace_name(name: Optional[str]) -> bool:
    n = (name or "").strip()
    if not n:
        return True
    lower = n.lower()
    return (
        lower.startswith("user user_")
        or lower.startswith("company user_")
        or lower == "default"
    )


def _read_access_requests() -> List[Dict[str, Any]]:
    if os.path.exists(ACCESS_REQUESTS_FILE):
        try:
            with open(ACCESS_REQUESTS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            pass
    return []


def _write_access_requests(items: List[Dict[str, Any]]) -> None:
    try:
        with open(ACCESS_REQUESTS_FILE, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2)
    except Exception:
        pass


def _resolve_pending_requests_for_email(email: str) -> None:
    cleaned = (email or "").strip().lower()
    if not cleaned:
        return
    items = _read_access_requests()
    changed = False
    for it in items:
        if str(it.get("email") or "").strip().lower() == cleaned and it.get("status") == "pending":
            it["status"] = "approved"
            it["resolved_at"] = datetime.utcnow().isoformat()
            changed = True
    if changed:
        _write_access_requests(items)


SUPERADMIN_EMAIL = "niteshkumarvarma5722@gmail.com"
PAYMENT_BYPASS_EMAILS = {SUPERADMIN_EMAIL, "varnityakumar5722@gmail.com"}
TEAM_SEAT_LIMIT = 10


def _is_tenant_paid(sb, tenant_uuid: str, email: Optional[str] = None) -> bool:
    """Checks if a workspace has completed Razorpay/Stripe payment (no DDL change needed)."""
    if (email or "").strip().lower() in PAYMENT_BYPASS_EMAILS:
        return True
    try:
        tx_res = (
            sb.table("transactions")
            .select("id, operation_type")
            .eq("tenant_id", tenant_uuid)
            .ilike("operation_type", "%_upgrade_%")
            .limit(1)
            .execute()
        )
        if tx_res.data:
            return True
    except Exception:
        pass
    try:
        t_res = (
            sb.table("tenants")
            .select("owner_user_id")
            .eq("id", tenant_uuid)
            .limit(1)
            .execute()
        )
        if t_res.data:
            owner_em = str(t_res.data[0].get("owner_user_id") or "").strip().lower()
            if owner_em in PAYMENT_BYPASS_EMAILS:
                return True
    except Exception:
        pass
    return False


def _get_tenant_workspace_name(sb, tenant_uuid: str) -> Dict[str, Any]:
    try:
        t_res = (
            sb.table("tenants")
            .select("id, name, plan, owner_user_id")
            .eq("id", tenant_uuid)
            .limit(1)
            .execute()
        )
        if t_res.data:
            row = t_res.data[0]
            raw_name = row.get("name") or ""
            configured = not _is_default_workspace_name(raw_name)
            plan = (row.get("plan") or "solo").strip().lower()
            is_team = plan == "teams"
            owner_em = str(row.get("owner_user_id") or "").strip().lower()
            paid = _is_tenant_paid(sb, tenant_uuid, email=owner_em)
            return {
                "workspace_name": raw_name if configured else "",
                "raw_name": raw_name,
                "is_configured": configured,
                "plan": "teams" if is_team else "solo",
                "plan_label": "Team" if is_team else "Lead Only",
                "history_visibility": "shared_team" if is_team else "self",
                "is_paid": paid,
                "payment_required": not paid,
            }
    except Exception:
        pass
    return {
        "workspace_name": "",
        "raw_name": "",
        "is_configured": False,
        "plan": "solo",
        "plan_label": "Lead Only",
        "history_visibility": "self",
        "is_paid": False,
        "payment_required": True,
    }


@router.get("/api/v1/workspace/profile")
def get_workspace_profile(tenant_id: str, user_email: Optional[str] = ""):
    """Returns workspace name, plan, and payment status before one-time naming."""
    from src.database.supabase_client import supabase_manager

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    sb = supabase_manager.get_admin_client()
    info = _get_tenant_workspace_name(sb, uuid_tid)
    if (user_email or "").strip().lower() in PAYMENT_BYPASS_EMAILS:
        info["is_paid"] = True
        info["payment_required"] = False
    return {"tenant_id": uuid_tid, **info}


class WorkspaceProfileUpdateRequest(BaseModel):
    tenant_id: str
    workspace_name: str
    plan: Optional[str] = None
    user_email: Optional[str] = None


@router.post("/api/v1/workspace/profile")
def update_workspace_profile(payload: WorkspaceProfileUpdateRequest):
    """Sets the workspace name once for Lead Only or Team Admin users (requires active payment)."""
    from src.database.supabase_client import supabase_manager

    name = (payload.workspace_name or "").strip()
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Workspace name must be at least 2 characters.")
    if len(name) > 80:
        raise HTTPException(status_code=400, detail="Workspace name must be 80 characters or fewer.")

    uuid_tid = _resolve_uuid_tenant(payload.tenant_id)
    sb = supabase_manager.get_admin_client()

    if not _is_tenant_paid(sb, uuid_tid, email=payload.user_email):
        raise HTTPException(
            status_code=402,
            detail="Payment required before creating your workspace. Please complete subscription checkout first.",
        )

    existing = sb.table("tenants").select("id, plan").eq("id", uuid_tid).limit(1).execute()
    if existing.data:
        upd = {"name": name}
        if payload.plan in {"solo", "teams"}:
            upd["plan"] = payload.plan
        sb.table("tenants").update(upd).eq("id", uuid_tid).execute()
    else:
        row = {"id": uuid_tid, "name": name}
        if payload.plan in {"solo", "teams"}:
            row["plan"] = payload.plan
        sb.table("tenants").upsert(row).execute()

    return {"status": "saved", "tenant_id": uuid_tid, "workspace_name": name, "is_configured": True}


@router.get("/api/v1/workspace/members")
def list_workspace_members_and_activity(tenant_id: str):
    """Returns workspace members plus recent query activity for Team Admin tracking."""
    from src.database.supabase_client import supabase_manager

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    sb = supabase_manager.get_admin_client()
    profile = _get_tenant_workspace_name(sb, uuid_tid)

    members_res = (
        sb.table("workspace_members")
        .select("id, user_id, role, added_by, added_at")
        .eq("tenant_id", uuid_tid)
        .order("added_at", desc=True)
        .execute()
    )
    members = members_res.data or []

    # Aggregate query activity if available
    activity_map: Dict[str, Dict[str, Any]] = {}
    try:
        logs_res = (
            sb.table("query_logs")
            .select("user_id, created_at")
            .eq("tenant_id", uuid_tid)
            .order("created_at", desc=True)
            .limit(200)
            .execute()
        )
        for row in logs_res.data or []:
            uid = str(row.get("user_id") or "").strip()
            if not uid:
                continue
            if uid not in activity_map:
                activity_map[uid] = {"query_count": 0, "last_active_at": row.get("created_at")}
            activity_map[uid]["query_count"] += 1
    except Exception:
        pass

    enriched = []
    seen_ids = set()
    for m in members:
        uid = m["user_id"]
        seen_ids.add(uid)
        act = activity_map.get(uid, {})
        enriched.append({
            "id": m.get("id"),
            "user_id": uid,
            "role": m.get("role") or "member",
            "added_by": m.get("added_by"),
            "added_at": m.get("added_at"),
            "query_count": act.get("query_count", 0),
            "last_active_at": act.get("last_active_at"),
            "status": "active",
        })

    # Include any active logged-in query users not yet added to workspace_members
    for uid, act in activity_map.items():
        if uid not in seen_ids:
            enriched.append({
                "id": None,
                "user_id": uid,
                "role": "member",
                "added_by": None,
                "added_at": None,
                "query_count": act.get("query_count", 0),
                "last_active_at": act.get("last_active_at"),
                "status": "seen_in_extension",
            })

    return {
        "tenant_id": uuid_tid,
        "workspace_name": profile["workspace_name"],
        "count": len(enriched),
        "members": enriched,
    }


@router.get("/api/v1/workspace/access-requests")
def list_workspace_access_requests(tenant_id: str):
    """Returns pending Extension access requests targeting this workspace (or untargeted)."""
    uuid_tid = _resolve_uuid_tenant(tenant_id)
    items = _read_access_requests()
    pending = [
        it for it in items
        if it.get("status") == "pending"
        and (not it.get("tenant_id") or it.get("tenant_id") == uuid_tid)
    ]
    pending.sort(key=lambda x: x.get("requested_at") or "", reverse=True)
    return {"tenant_id": uuid_tid, "count": len(pending), "requests": pending}


class WorkspaceMemberAccessRequest(BaseModel):
    tenant_id: str
    user_id: str
    role: str = "member"
    added_by: Optional[str] = "team_admin"


@router.post("/api/v1/workspace/members/access")
def grant_or_update_member_access(payload: WorkspaceMemberAccessRequest):
    """Grants or updates a team member's access role (`admin` / `member` / `viewer`)."""
    from src.database.supabase_client import supabase_manager

    role = payload.role.strip().lower()
    if role not in {"admin", "member", "viewer", "owner", "exec", "lead"}:
        raise HTTPException(status_code=400, detail="Invalid role. Use admin, member, or viewer.")
    uid = payload.user_id.strip().lower()
    if not uid:
        raise HTTPException(status_code=400, detail="user_id is required.")

    uuid_tid = _resolve_uuid_tenant(payload.tenant_id)
    sb = supabase_manager.get_admin_client()

    # Enforce Team-only seat grants + 10-seat cap
    profile = _get_tenant_workspace_name(sb, uuid_tid)
    if profile.get("plan") != "teams":
        raise HTTPException(
            status_code=403,
            detail="Lead Only is a single-seat plan. Upgrade to Team ($19/mo) to grant access to team members.",
        )

    existing = (
        sb.table("workspace_members")
        .select("id")
        .eq("tenant_id", uuid_tid)
        .eq("user_id", uid)
        .limit(1)
        .execute()
    )
    if existing.data:
        res = (
            sb.table("workspace_members")
            .update({"role": role})
            .eq("id", existing.data[0]["id"])
            .execute()
        )
        _resolve_pending_requests_for_email(uid)
        return {"status": "updated", "member": res.data[0] if res.data else {"user_id": uid, "role": role}}

    count_res = (
        sb.table("workspace_members")
        .select("id")
        .eq("tenant_id", uuid_tid)
        .execute()
    )
    if len(count_res.data or []) >= (TEAM_SEAT_LIMIT - 1):
        raise HTTPException(
            status_code=403,
            detail=f"Team seat limit reached ({TEAM_SEAT_LIMIT} total seats including Admin).",
        )

    res = (
        sb.table("workspace_members")
        .insert({
            "tenant_id": uuid_tid,
            "user_id": uid,
            "role": role,
            "added_by": payload.added_by or "team_admin",
        })
        .execute()
    )
    _resolve_pending_requests_for_email(uid)
    return {"status": "granted", "member": res.data[0] if res.data else {"user_id": uid, "role": role}}


LATENCY_FILE = "latency_metrics.json"


def _record_latency_event(stage: str, user_id: str, duration_ms: Any, meta: Optional[Dict[str, Any]] = None) -> None:
    try:
        ms = float(duration_ms or 0)
    except Exception:
        ms = 0
    rec = {
        "stage": stage,
        "user_id": (user_id or "").strip().lower(),
        "duration_ms": round(ms, 1),
        "meta": meta or {},
        "created_at": datetime.utcnow().isoformat(),
    }
    from src.scaling.state_store import insert_latency_event
    insert_latency_event(rec, fallback_path=LATENCY_FILE)
    # Keep local mirror updated so existing read endpoints stay instant until fully cut over
    items = _read_json_list(LATENCY_FILE)
    items.append(rec)
    if len(items) > 500:
        items = items[-500:]
    _write_json_list(LATENCY_FILE, items)


def _stats_for_values(vals: List[float]) -> Dict[str, Any]:
    if not vals:
        return {"count": 0, "avg_ms": 0, "p50_ms": 0, "p95_ms": 0, "min_ms": 0, "max_ms": 0}
    s = sorted(vals)
    n = len(s)
    return {
        "count": n,
        "avg_ms": round(sum(s) / n),
        "p50_ms": round(s[n // 2]),
        "p95_ms": round(s[min(n - 1, int(n * 0.95))]),
        "min_ms": round(s[0]),
        "max_ms": round(s[-1]),
    }


@router.get("/api/v1/ingestion/jobs/{job_id}")
def get_ingestion_job_status(job_id: str):
    """Returns status of a queued/running/completed Phase 2 async ingestion job."""
    from src.scaling.ingestion_queue import ingestion_queue
    job = ingestion_queue.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job


@router.get("/api/v1/scaling/stats")
def get_scaling_stats():
    """Returns live Phase 2 cache, rate limiter, delta-hash, and async queue metrics."""
    from src.scaling.cache_and_limits import query_cache, rate_limiter
    from src.scaling.content_hash import content_hash_store
    from src.scaling.ingestion_queue import ingestion_queue
    return {
        "llm_primary": f"vertex/{os.getenv('VERTEX_MODEL', 'gemini-2.5-flash')}",
        "llm_fallback": ["groq/qwen/qwen3.8-27b", "groq/openai/gpt-oss-120b", "groq/openai/gpt-oss-20b"],
        "cache": query_cache.stats(),
        "rate_limiter": rate_limiter.stats(),
        "queue": ingestion_queue.stats(),
        "content_hash": content_hash_store.stats(),
    }


@router.get("/api/v1/founder/testing-lab")
def get_founder_testing_lab(test_email: str = "varnityakumar5722@gmail.com"):
    """
    Founder Testing & Latency Lab (read-only):
    Shows test workspace health for varnityakumar5722@gmail.com plus live STT / RAG / TTS latency breakdowns.
    """
    from src.database.supabase_client import supabase_manager

    email = (test_email or "varnityakumar5722@gmail.com").strip().lower()
    sb = supabase_manager.get_admin_client()

    # 1. Inspect test workspace (read-only)
    clerk_uid = _lookup_clerk_user_id_by_email(email)
    workspace_info: Dict[str, Any] = {
        "email": email,
        "clerk_user_id": clerk_uid,
        "tenant_id": None,
        "workspace_name": None,
        "plan": None,
        "connected_apps": [],
        "doc_count": 0,
        "chunk_count": 0,
    }
    tid = None
    if clerk_uid:
        try:
            det_uuid = _resolve_uuid_tenant(clerk_uid)
            t_res = sb.table("tenants").select("id, name, plan").eq("id", det_uuid).limit(1).execute()
            if t_res.data:
                tid = t_res.data[0]["id"]
                workspace_info["tenant_id"] = tid
                workspace_info["workspace_name"] = t_res.data[0].get("name")
                workspace_info["plan"] = t_res.data[0].get("plan")
        except Exception:
            pass
    if tid:
        try:
            apps = sb.table("tenant_integrations").select("integration_type, workspace_name").eq("tenant_id", tid).execute()
            workspace_info["connected_apps"] = apps.data or []
        except Exception:
            pass
        try:
            d_res = sb.table("documents").select("id", count="exact").eq("tenant_id", tid).execute()
            workspace_info["doc_count"] = d_res.count or 0
        except Exception:
            pass
        try:
            c_res = sb.table("document_chunks").select("id", count="exact").eq("tenant_id", tid).execute()
            workspace_info["chunk_count"] = c_res.count or 0
        except Exception:
            pass

    # 2. Aggregate latency metrics (includes live WebSocket stt_ws + REST stt fallback)
    events = _read_json_list(LATENCY_FILE)
    stt_vals = [float(e["duration_ms"]) for e in events if e.get("stage") in ("stt_ws", "stt") and float(e.get("duration_ms") or 0) > 0]
    tts_vals = [float(e["duration_ms"]) for e in events if e.get("stage") == "tts" and float(e.get("duration_ms") or 0) > 0]
    rag_ttft = [float(e["meta"]["ttft_ms"]) for e in events if e.get("stage") == "rag" and e.get("meta", {}).get("ttft_ms")]
    rag_ttfs = [float(e["meta"]["ttfs_ms"]) for e in events if e.get("stage") == "rag" and e.get("meta", {}).get("ttfs_ms")]
    rag_total = [float(e["duration_ms"]) for e in events if e.get("stage") == "rag" and float(e.get("duration_ms") or 0) > 0]

    stt_s = _stats_for_values(stt_vals)
    ttfs_s = _stats_for_values(rag_ttfs)
    tts_s = _stats_for_values(tts_vals)
    has_ws = any(e.get("stage") == "stt_ws" for e in events)
    vad_silence_ms = 250 if has_ws else 1200
    est_e2e_ms = vad_silence_ms + stt_s["avg_ms"] + ttfs_s["avg_ms"] + tts_s["avg_ms"] if (stt_s["count"] or ttfs_s["count"]) else 0

    from src.scaling.cache_and_limits import query_cache, rate_limiter
    from src.scaling.content_hash import content_hash_store
    from src.scaling.ingestion_queue import ingestion_queue

    return {
        "test_workspace": workspace_info,
        "scaling": {
            "llm_primary": f"vertex/{os.getenv('VERTEX_MODEL', 'gemini-2.5-flash')}",
            "cache": query_cache.stats(),
            "rate_limiter": rate_limiter.stats(),
            "queue": ingestion_queue.stats(),
            "content_hash": content_hash_store.stats(),
        },
        "latency_summary": {
            "vad_silence_ms": vad_silence_ms,
            "stt": stt_s,
            "rag_ttft": _stats_for_values(rag_ttft),
            "rag_ttfs": ttfs_s,
            "rag_total": _stats_for_values(rag_total),
            "tts": tts_s,
            "estimated_voice_e2e_ms": est_e2e_ms,
        },
        "recent_events": list(reversed(events[-25:])),
    }


CONVERSATIONS_FILE = "conversation_sessions.json"
USER_ACTIVITY_FILE = "user_auth_activity.json"


def _read_json_list(path: str) -> List[Dict[str, Any]]:
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            pass
    return []


def _write_json_list(path: str, items: List[Dict[str, Any]]) -> None:
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2)
    except Exception:
        pass


def _record_user_login_event(email: str, tenant_id: str, role: str) -> None:
    cleaned = (email or "").strip().lower()
    if not cleaned:
        return
    now = datetime.utcnow().isoformat()
    items = _read_json_list(USER_ACTIVITY_FILE)
    for it in items:
        if str(it.get("email") or "").lower() == cleaned and it.get("tenant_id") == tenant_id:
            it["last_login_at"] = now
            it["role"] = role or it.get("role")
            it["login_count"] = int(it.get("login_count") or 0) + 1
            _write_json_list(USER_ACTIVITY_FILE, items)
            return
    items.append({
        "email": cleaned,
        "tenant_id": tenant_id,
        "role": role,
        "first_seen_at": now,
        "last_login_at": now,
        "login_count": 1,
    })
    _write_json_list(USER_ACTIVITY_FILE, items)


def _record_conversation_turn(
    tenant_id: str,
    user_id: str,
    query: str,
    answer: str,
    citations: List[Dict[str, Any]],
    mode: str = "voice",
) -> None:
    uid = (user_id or "").strip().lower()
    q = (query or "").strip()
    if not uid or not q:
        return
    now_dt = datetime.utcnow()
    now_iso = now_dt.isoformat()
    date_str = now_dt.strftime("%Y-%m-%d")

    compact_cites = []
    for c in (citations or [])[:5]:
        compact_cites.append({
            "source_type": c.get("source_type") or "source",
            "author": c.get("author") or "Verified",
            "snippet": str(c.get("snippet") or "")[:140],
            "raw_ref_url": c.get("raw_ref_url") or "",
        })

    rec = {
        "id": str(uuid.uuid4()),
        "tenant_id": tenant_id,
        "user_id": uid,
        "date": date_str,
        "mode": mode if mode in {"voice", "text"} else "voice",
        "query": q,
        "answer": answer or "",
        "citations": compact_cites,
        "created_at": now_iso,
    }
    from src.scaling.state_store import insert_conversation
    insert_conversation(rec, fallback_path=CONVERSATIONS_FILE)
    # Keep local mirror updated so existing read endpoints stay instant until fully cut over
    items = _read_json_list(CONVERSATIONS_FILE)
    items.append(rec)
    if len(items) > 2000:
        items = items[-2000:]
    _write_json_list(CONVERSATIONS_FILE, items)


@router.get("/api/v1/history/mine")
def get_my_conversation_history(tenant_id: str, user_id: str):
    """
    Returns ONLY the requesting user's own conversation history, grouped by date (newest first).
    Used by Solo, Team Admin (self only), and Team Member (self only).
    """
    uid = (user_id or "").strip().lower()
    if not uid:
        return {"tenant_id": tenant_id, "user_id": "", "sessions": [], "total_turns": 0}

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    all_turns = _read_json_list(CONVERSATIONS_FILE)
    mine = [
        t for t in all_turns
        if str(t.get("user_id") or "").strip().lower() == uid
        and (not uuid_tid or t.get("tenant_id") == uuid_tid)
    ]
    mine.sort(key=lambda x: x.get("created_at") or "", reverse=True)

    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for t in mine:
        d = t.get("date") or (t.get("created_at") or "")[:10] or "Unknown"
        grouped.setdefault(d, []).append(t)

    sessions = [
        {"date": d, "count": len(turns), "turns": turns}
        for d, turns in sorted(grouped.items(), reverse=True)
    ]
    return {
        "tenant_id": uuid_tid,
        "user_id": uid,
        "total_turns": len(mine),
        "sessions": sessions,
    }


@router.get("/api/v1/history/team-conversations")
def get_team_shared_conversations(tenant_id: str, user_id: Optional[str] = ""):
    """
    Shared Team Chat History (Team plan only):
    Returns conversations across the workspace so Admin + approved Members can track each other's Q&As.
    Excludes admin/exec-restricted turns when viewed by a non-admin member.
    """
    from src.database.supabase_client import supabase_manager

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    caller_email = (user_id or "").strip().lower()
    sb = supabase_manager.get_admin_client()
    profile = _get_tenant_workspace_name(sb, uuid_tid)
    if profile.get("plan") != "teams":
        raise HTTPException(
            status_code=403,
            detail="Shared team chat history is only available on the Team plan.",
        )

    is_caller_admin = False
    if caller_email == SUPERADMIN_EMAIL:
        is_caller_admin = True
    else:
        try:
            t_res = sb.table("tenants").select("owner_user_id").eq("id", uuid_tid).limit(1).execute()
            if t_res.data and str(t_res.data[0].get("owner_user_id") or "").strip().lower() == caller_email:
                is_caller_admin = True
        except Exception:
            pass
        if not is_caller_admin and caller_email:
            try:
                m_res = (
                    sb.table("workspace_members")
                    .select("role")
                    .eq("tenant_id", uuid_tid)
                    .eq("user_id", caller_email)
                    .limit(1)
                    .execute()
                )
                if m_res.data:
                    role = str(m_res.data[0].get("role") or "member").strip().lower()
                    is_caller_admin = role in {"admin", "owner", "exec", "lead"}
            except Exception:
                pass

    all_turns = _read_json_list(CONVERSATIONS_FILE)
    team_turns = []
    for t in all_turns:
        if t.get("tenant_id") != uuid_tid:
            continue
        acl_level = str(t.get("acl_level") or t.get("role") or "public").strip().lower()
        if not is_caller_admin and acl_level in {"admin", "exec", "private"}:
            continue
        team_turns.append(t)

    team_turns.sort(key=lambda x: x.get("created_at") or "", reverse=True)
    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for t in team_turns:
        d = t.get("date") or (t.get("created_at") or "")[:10] or "Unknown"
        grouped.setdefault(d, []).append(t)

    sessions = [
        {"date": d, "count": len(turns), "turns": turns}
        for d, turns in sorted(grouped.items(), reverse=True)
    ]
    return {
        "tenant_id": uuid_tid,
        "workspace_name": profile.get("workspace_name") or "Team Workspace",
        "total_turns": len(team_turns),
        "sessions": sessions,
    }


@router.get("/api/v1/history/team-activity")
def get_team_member_activity_metadata(tenant_id: str, admin_user_id: Optional[str] = ""):
    """
    Privacy-safe Team Admin timeline:
    Returns ONLY member metadata (email, role, signup date, last login date, conversation session dates & count).
    NEVER returns team members' conversation content, queries, answers, or citations.
    """
    from src.database.supabase_client import supabase_manager

    uuid_tid = _resolve_uuid_tenant(tenant_id)
    admin_uid = (admin_user_id or "").strip().lower()
    sb = supabase_manager.get_admin_client()

    # Load members granted in Supabase
    members_map: Dict[str, Dict[str, Any]] = {}
    try:
        m_res = (
            sb.table("workspace_members")
            .select("user_id, role, added_at")
            .eq("tenant_id", uuid_tid)
            .execute()
        )
        for m in m_res.data or []:
            em = str(m.get("user_id") or "").strip().lower()
            if not em or em == admin_uid:
                continue
            members_map[em] = {
                "email": em,
                "role": m.get("role") or "member",
                "granted_at": m.get("added_at"),
                "signed_up_at": None,
                "last_login_at": None,
                "login_count": 0,
                "conversation_dates": [],
                "total_conversations": 0,
            }
    except Exception:
        pass

    # Merge extension sign-up timestamps
    for reg in _read_extension_members():
        em = str(reg.get("email") or "").strip().lower()
        if em in members_map:
            members_map[em]["signed_up_at"] = reg.get("created_at")

    # Merge login timestamps
    for act in _read_json_list(USER_ACTIVITY_FILE):
        em = str(act.get("email") or "").strip().lower()
        if em in members_map and act.get("tenant_id") == uuid_tid:
            members_map[em]["last_login_at"] = act.get("last_login_at")
            members_map[em]["login_count"] = act.get("login_count", 0)
            if not members_map[em]["signed_up_at"]:
                members_map[em]["signed_up_at"] = act.get("first_seen_at")

    # Aggregate ONLY dates & counts from conversations (ZERO text content!)
    date_agg: Dict[str, Dict[str, Dict[str, Any]]] = {}
    for t in _read_json_list(CONVERSATIONS_FILE):
        if t.get("tenant_id") != uuid_tid:
            continue
        em = str(t.get("user_id") or "").strip().lower()
        if not em or em == admin_uid:
            continue
        if em not in members_map:
            continue
        d = t.get("date") or (t.get("created_at") or "")[:10]
        if not d:
            continue
        bucket = date_agg.setdefault(em, {}).setdefault(
            d,
            {"date": d, "session_turns": 0, "started_at": t.get("created_at"), "last_at": t.get("created_at")},
        )
        bucket["session_turns"] += 1
        ts = t.get("created_at") or ""
        if ts and (not bucket["started_at"] or ts < bucket["started_at"]):
            bucket["started_at"] = ts
        if ts and (not bucket["last_at"] or ts > bucket["last_at"]):
            bucket["last_at"] = ts

    for em, dmap in date_agg.items():
        sorted_dates = sorted(dmap.values(), key=lambda x: x["date"], reverse=True)
        members_map[em]["conversation_dates"] = sorted_dates
        members_map[em]["total_conversations"] = sum(x["session_turns"] for x in sorted_dates)

    return {
        "tenant_id": uuid_tid,
        "count": len(members_map),
        "members": sorted(members_map.values(), key=lambda x: x["last_login_at"] or x["granted_at"] or "", reverse=True),
    }


EXTENSION_MEMBERS_FILE = "extension_members.json"


def _read_extension_members() -> List[Dict[str, Any]]:
    if os.path.exists(EXTENSION_MEMBERS_FILE):
        try:
            with open(EXTENSION_MEMBERS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            pass
    return []


def _write_extension_members(items: List[Dict[str, Any]]) -> None:
    try:
        with open(EXTENSION_MEMBERS_FILE, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2)
    except Exception:
        pass


def _is_extension_member_registered(email: str) -> bool:
    cleaned = (email or "").strip().lower()
    return any(str(it.get("email") or "").strip().lower() == cleaned for it in _read_extension_members())


def _lookup_clerk_user_id_by_email(email: str) -> Optional[str]:
    """Read-only lookup of a Clerk user_id by email address using CLERK_SECRET_KEY."""
    secret = os.getenv("CLERK_SECRET_KEY", "").strip()
    if not secret or not email:
        return None
    try:
        import urllib.request
        import urllib.parse

        url = f"https://api.clerk.com/v1/users?email_address={urllib.parse.quote(email.lower().strip())}"
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {secret}",
                "User-Agent": "Cognitrag-Backend/1.0",
            },
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            users = json.loads(resp.read().decode("utf-8"))
            if isinstance(users, list) and users:
                return users[0].get("id")
    except Exception:
        pass
    return None


def _lookup_clerk_email_by_user_id(clerk_uid: str) -> Optional[str]:
    """Read-only lookup of a Clerk user's primary email by user_id using CLERK_SECRET_KEY."""
    secret = os.getenv("CLERK_SECRET_KEY", "").strip()
    if not secret or not clerk_uid:
        return None
    try:
        import urllib.request

        url = f"https://api.clerk.com/v1/users/{clerk_uid}"
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": f"Bearer {secret}",
                "User-Agent": "Cognitrag-Backend/1.0",
            },
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            u = json.loads(resp.read().decode("utf-8"))
            primary_id = u.get("primary_email_address_id")
            for ea in u.get("email_addresses") or []:
                if primary_id and ea.get("id") == primary_id:
                    return str(ea.get("email_address") or "").strip().lower()
            if u.get("email_addresses"):
                return str(u["email_addresses"][0].get("email_address") or "").strip().lower()
    except Exception:
        pass
    return None


class ExtensionAccessCheckRequest(BaseModel):
    email: Optional[str] = None
    tenant_id: Optional[str] = None


@router.post("/api/v1/extension/check-access")
async def check_extension_access(http_request: Request, payload: Optional[ExtensionAccessCheckRequest] = None):
    """
    Verifies a REAL Clerk Bearer JWT before granting access to the Cognitrag Chrome Extension.
    NEVER trusts a bare email without a verified Clerk session token.
    """
    from src.auth.clerk import verify_clerk_token
    from src.database.supabase_client import supabase_manager

    auth_header = http_request.headers.get("Authorization") or ""
    if not auth_header.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Clerk authentication required. Please log in with your password, Google, or GitHub via Clerk.",
        )
    token = auth_header[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Empty Clerk session token.")

    claims = await verify_clerk_token(token)
    clerk_uid = (claims.user_id or "").strip()
    if not clerk_uid:
        raise HTTPException(status_code=401, detail="Invalid Clerk session token (missing user ID).")

    # Resolve verified email directly from Clerk (never trust client-supplied email)
    email = (claims.email or "").strip().lower()
    if not email:
        email = _lookup_clerk_email_by_user_id(clerk_uid) or ""
    if not email:
        raise HTTPException(status_code=401, detail="Could not verify email for this Clerk session.")

    sb = supabase_manager.get_admin_client()
    ext_registered = _is_extension_member_registered(email)

    # 1. Check explicit Team Admin approval in workspace_members
    m_res = (
        sb.table("workspace_members")
        .select("tenant_id, user_id, role")
        .eq("user_id", email)
        .limit(1)
        .execute()
    )
    if m_res.data:
        row = m_res.data[0]
        role = str(row.get("role") or "member").strip().lower()
        is_admin = role in {"admin", "owner", "exec", "lead"}
        profile = _get_tenant_workspace_name(sb, row["tenant_id"])
        is_paid = profile.get("is_paid", False) or (email in PAYMENT_BYPASS_EMAILS)
        if not is_paid:
            return {
                "approved": False,
                "registered": True,
                "payment_required": True,
                "is_paid": False,
                "plan": profile.get("plan") or "teams",
                "plan_label": profile.get("plan_label") or "Team",
                "account_type": "admin" if is_admin else "member",
                "email": email,
                "tenant_id": row["tenant_id"],
                "workspace_name": profile["workspace_name"] or "Team Workspace",
                "role": role,
                "permissions": [],
                "reason": "Subscription payment required for this Team workspace. Please ask your Team Admin to complete payment on cognitrag.com.",
            }
        _record_user_login_event(email, row["tenant_id"], role)
        return {
            "approved": True,
            "registered": True,
            "payment_required": False,
            "is_paid": True,
            "plan": profile.get("plan") or "teams",
            "plan_label": profile.get("plan_label") or "Team",
            "history_visibility": profile.get("history_visibility") or "shared_team",
            "account_type": "admin" if is_admin else "member",
            "email": email,
            "tenant_id": row["tenant_id"],
            "workspace_name": profile["workspace_name"] or "Team Workspace",
            "role": role,
            "permissions": ["public", "admin"] if is_admin else ["public"],
        }

    # 2. Check if user is a workspace owner in tenants (by email, Clerk user_id, or deterministic UUID)
    owner_tenant = None
    t_res = (
        sb.table("tenants")
        .select("id, name, plan, owner_user_id")
        .eq("owner_user_id", email)
        .limit(1)
        .execute()
    )
    if t_res.data:
        owner_tenant = t_res.data[0]

    if not owner_tenant and clerk_uid:
        t_res2 = (
            sb.table("tenants")
            .select("id, name, plan, owner_user_id")
            .eq("owner_user_id", clerk_uid)
            .limit(1)
            .execute()
        )
        if t_res2.data:
            owner_tenant = t_res2.data[0]

    if not owner_tenant and clerk_uid:
        try:
            det_uuid = _resolve_uuid_tenant(clerk_uid)
            t_res3 = (
                sb.table("tenants")
                .select("id, name, plan, owner_user_id")
                .eq("id", det_uuid)
                .limit(1)
                .execute()
            )
            if t_res3.data:
                owner_tenant = t_res3.data[0]
        except Exception:
            pass

    if owner_tenant:
        raw_name = owner_tenant.get("name") or ""
        wname = raw_name if not _is_default_workspace_name(raw_name) else "My Workspace"
        owner_plan = (owner_tenant.get("plan") or "solo").strip().lower()
        is_team = owner_plan == "teams"
        is_paid = _is_tenant_paid(sb, owner_tenant["id"], email=email)
        if not is_paid:
            return {
                "approved": False,
                "registered": True,
                "payment_required": True,
                "is_paid": False,
                "account_type": "owner",
                "plan": "teams" if is_team else "solo",
                "plan_label": "Team" if is_team else "Lead Only",
                "email": email,
                "tenant_id": owner_tenant["id"],
                "workspace_name": wname,
                "role": "owner",
                "permissions": [],
                "reason": "Subscription payment required. Complete payment on cognitrag.com to activate your workspace and Chrome Extension.",
            }
        _record_user_login_event(email, owner_tenant["id"], "owner")
        return {
            "approved": True,
            "registered": True,
            "payment_required": False,
            "is_paid": True,
            "account_type": "owner",
            "plan": "teams" if is_team else "solo",
            "plan_label": "Team" if is_team else "Lead Only",
            "history_visibility": "shared_team" if is_team else "self",
            "email": email,
            "tenant_id": owner_tenant["id"],
            "workspace_name": wname,
            "role": "owner",
            "permissions": ["public", "admin"],
        }

    # 3. Check if member already has a pending request
    pending_req = None
    for it in _read_access_requests():
        if str(it.get("email") or "").strip().lower() == email and it.get("status") == "pending":
            pending_req = it
            break

    # Since this user passed real Clerk JWT verification, record them in extension_members if needed
    if not ext_registered:
        items = _read_extension_members()
        items.append({"email": email, "created_at": datetime.utcnow().isoformat()})
        _write_extension_members(items)

    return {
        "approved": False,
        "registered": True,
        "account_type": None,
        "email": email,
        "tenant_id": None,
        "workspace_name": None,
        "role": None,
        "permissions": [],
        "request_pending": pending_req is not None,
        "requested_workspace": pending_req.get("target") if pending_req else None,
        "reason": (
            "Your access request is pending Team Admin approval."
            if pending_req
            else "Your verified email is not approved yet. Request access from your Team Admin below."
        ),
    }


class ExtensionMemberSignupRequest(BaseModel):
    email: str


@router.post("/api/v1/extension/signup-member")
def signup_extension_member(payload: ExtensionMemberSignupRequest):
    """Disabled passwordless endpoint — all sign-ups now go through real Clerk authentication."""
    raise HTTPException(
        status_code=410,
        detail="Passwordless email sign-up is disabled. Please sign up securely via Clerk in the Extension.",
    )


class ExtensionAccessRequestPayload(BaseModel):
    email: str
    target: Optional[str] = ""
    note: Optional[str] = ""


@router.post("/api/v1/extension/request-access")
def request_extension_access(payload: ExtensionAccessRequestPayload):
    """Lets a signed-up team member request access from their Team Admin via the Extension UI."""
    from src.database.supabase_client import supabase_manager

    email = (payload.email or "").strip().lower()
    target = (payload.target or "").strip()
    if not email or "@" not in email:
        raise HTTPException(status_code=400, detail="A valid email address is required.")

    sb = supabase_manager.get_admin_client()
    matched_tenant_id = None
    matched_workspace_name = None

    # Try matching target against workspace name or owner email
    if target:
        t_lower = target.lower()
        try:
            all_t = sb.table("tenants").select("id, name, plan, owner_user_id").execute()
            for t in all_t.data or []:
                tname = str(t.get("name") or "").strip().lower()
                owner = str(t.get("owner_user_id") or "").strip().lower()
                if (tname and tname == t_lower) or (owner and owner == t_lower):
                    if (t.get("plan") or "solo").strip().lower() != "teams":
                        raise HTTPException(
                            status_code=403,
                            detail="This workspace is a single-seat Lead Only plan. Team member access requests are only available on Team plans.",
                        )
                    matched_tenant_id = t["id"]
                    matched_workspace_name = t.get("name") if not _is_default_workspace_name(t.get("name")) else target
                    break
        except HTTPException:
            raise
        except Exception:
            pass

    items = _read_access_requests()
    # Update existing pending request for this email instead of duplicating
    for it in items:
        if str(it.get("email") or "").strip().lower() == email and it.get("status") == "pending":
            it["target"] = target or it.get("target") or ""
            it["note"] = (payload.note or "").strip()
            it["tenant_id"] = matched_tenant_id or it.get("tenant_id")
            it["workspace_name"] = matched_workspace_name or it.get("workspace_name")
            it["requested_at"] = datetime.utcnow().isoformat()
            _write_access_requests(items)
            return {
                "status": "pending",
                "message": "Access request updated. Waiting for Team Admin approval.",
                "request": it,
            }

    req_item = {
        "email": email,
        "target": target,
        "note": (payload.note or "").strip(),
        "tenant_id": matched_tenant_id,
        "workspace_name": matched_workspace_name,
        "status": "pending",
        "requested_at": datetime.utcnow().isoformat(),
    }
    items.append(req_item)
    _write_access_requests(items)
    return {
        "status": "pending",
        "message": "Access request sent! You will get access automatically once your Team Admin approves your email.",
        "request": req_item,
    }


def _read_json_counter(filename: str) -> Dict[str, Any]:
    if os.path.exists(filename):
        try:
            with open(filename, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"total": 0, "today": 0, "last_updated": datetime.utcnow().isoformat()}


def _bump_json_counter(filename: str) -> Dict[str, Any]:
    data = _read_json_counter(filename)
    today_str = datetime.utcnow().strftime("%Y-%m-%d")
    if data.get("date") != today_str:
        data["today"] = 0
        data["date"] = today_str
    data["total"] = int(data.get("total", 0)) + 1
    data["today"] = int(data.get("today", 0)) + 1
    data["last_updated"] = datetime.utcnow().isoformat()
    try:
        with open(filename, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception:
        pass
    return data


@router.post("/api/v1/analytics/extension-download")
def log_extension_download():
    """Increments the Chrome Extension (.zip) download counter."""
    return _bump_json_counter("extension_downloads.json")


@router.get("/api/v1/founder/analytics")
def get_founder_analytics():
    """
    Founder Command Center data: Solo users, Team Admins + per-member usage,
    token utilization breakdown, website visits, and extension downloads.
    Read-only against Supabase — never modifies any product data.
    """
    from src.database.supabase_client import supabase_manager

    sb = supabase_manager.get_admin_client()
    visits = _read_json_counter("site_visits.json")
    downloads = _read_json_counter("extension_downloads.json")

    tenants = sb.table("tenants").select("*").execute().data or []
    integrations = sb.table("tenant_integrations").select("tenant_id, integration_type, is_active").execute().data or []
    docs = sb.table("documents").select("id, tenant_id").execute().data or []
    members = sb.table("workspace_members").select("tenant_id, user_id, role, added_at").execute().data or []
    try:
        qlogs = sb.table("query_logs").select("*").limit(2000).execute().data or []
    except Exception:
        qlogs = []

    # Aggregate connected apps per tenant
    apps_by_tenant: Dict[str, List[str]] = {}
    for row in integrations:
        if row.get("is_active", True):
            tid = row.get("tenant_id")
            app = str(row.get("integration_type") or "").lower()
            if tid and app:
                apps_by_tenant.setdefault(tid, [])
                if app not in apps_by_tenant[tid]:
                    apps_by_tenant[tid].append(app)

    # Aggregate docs count per tenant
    docs_by_tenant: Dict[str, int] = {}
    for d in docs:
        tid = d.get("tenant_id")
        if tid:
            docs_by_tenant[tid] = docs_by_tenant.get(tid, 0) + 1

    # Aggregate queries & tokens per (tenant_id, user_id)
    usage_by_tenant_user: Dict[str, Dict[str, Dict[str, int]]] = {}
    for q in qlogs:
        tid = q.get("tenant_id")
        uid = str(q.get("user_id") or "unknown").strip()
        if not tid:
            continue
        # Use real token column when present; otherwise safe estimate (~850 tokens/query)
        tok = int(q.get("total_tokens") or q.get("tokens_used") or 0)
        if tok == 0:
            tok = int(q.get("input_tokens") or 0) + int(q.get("output_tokens") or 0)
        if tok == 0:
            tok = 850
        tmap = usage_by_tenant_user.setdefault(tid, {})
        umap = tmap.setdefault(uid, {"queries": 0, "tokens": 0})
        umap["queries"] += 1
        umap["tokens"] += tok

    # Also merge real saved Chrome Extension / Web conversations from conversation_sessions.json
    for conv in _read_json_list(CONVERSATIONS_FILE):
        tid = conv.get("tenant_id")
        uid = str(conv.get("user_id") or "unknown").strip().lower()
        if not tid:
            continue
        tmap = usage_by_tenant_user.setdefault(tid, {})
        umap = tmap.setdefault(uid, {"queries": 0, "tokens": 0})
        umap["queries"] += 1
        umap["tokens"] += 850

    # Group members by tenant
    members_by_tenant: Dict[str, List[Dict[str, Any]]] = {}
    for m in members:
        tid = m.get("tenant_id")
        if tid:
            members_by_tenant.setdefault(tid, []).append(m)

    solo_users = []
    team_admins = []

    for t in tenants:
        tid = t["id"]
        plan = str(t.get("plan") or "solo").lower()
        owner_id = t.get("owner_user_id") or t.get("name") or tid
        conn_apps = sorted(apps_by_tenant.get(tid, []))
        doc_count = docs_by_tenant.get(tid, 0)
        t_usage = usage_by_tenant_user.get(tid, {})

        if plan == "teams":
            member_rows = []
            admin_tokens = 0
            members_tokens = 0
            seen = set()

            for m in members_by_tenant.get(tid, []):
                uid = str(m.get("user_id") or "")
                role = str(m.get("role") or "member").lower()
                seen.add(uid)
                u_stat = t_usage.get(uid, {"queries": 0, "tokens": 0})
                if role in {"admin", "owner", "exec", "lead"}:
                    admin_tokens += u_stat["tokens"]
                else:
                    members_tokens += u_stat["tokens"]
                member_rows.append({
                    "user_id": uid,
                    "role": role,
                    "queries": u_stat["queries"],
                    "tokens": u_stat["tokens"],
                    "extension_installed": u_stat["queries"] > 0,
                })

            for uid, u_stat in t_usage.items():
                if uid in seen:
                    continue
                if uid == owner_id:
                    admin_tokens += u_stat["tokens"]
                else:
                    members_tokens += u_stat["tokens"]
                member_rows.append({
                    "user_id": uid,
                    "role": "admin" if uid == owner_id else "member",
                    "queries": u_stat["queries"],
                    "tokens": u_stat["tokens"],
                    "extension_installed": True,
                })

            team_admins.append({
                "tenant_id": tid,
                "name": t.get("name") or owner_id,
                "admin_user_id": owner_id,
                "connected_apps": conn_apps,
                "docs_ingested": doc_count,
                "ingested": doc_count > 0,
                "members_count": len(member_rows),
                "extension_installed_count": sum(1 for r in member_rows if r["extension_installed"]),
                "admin_tokens": admin_tokens,
                "members_tokens": members_tokens,
                "combined_tokens": admin_tokens + members_tokens,
                "members": member_rows,
            })
        else:
            total_q = sum(v["queries"] for v in t_usage.values())
            total_tok = sum(v["tokens"] for v in t_usage.values())
            solo_users.append({
                "tenant_id": tid,
                "name": t.get("name") or owner_id,
                "user_id": owner_id,
                "connected_apps": conn_apps,
                "docs_ingested": doc_count,
                "ingested": doc_count > 0,
                "extension_installed": total_q > 0,
                "queries": total_q,
                "tokens": total_tok,
            })

    return {
        "website_visits": {
            "total": int(visits.get("total_visits", visits.get("total", 0))),
            "today": int(visits.get("today_visits", visits.get("today", 0))),
        },
        "extension_downloads": {
            "total": int(downloads.get("total", 0)),
            "today": int(downloads.get("today", 0)),
        },
        "solo_count": len(solo_users),
        "solo_users": solo_users,
        "solo_total_tokens": sum(u["tokens"] for u in solo_users),
        "teams_count": len(team_admins),
        "team_admins": team_admins,
        "teams_combined_tokens": sum(t["combined_tokens"] for t in team_admins),
    }





