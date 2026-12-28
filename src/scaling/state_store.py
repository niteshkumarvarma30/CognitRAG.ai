"""
Phase 2 Stateless Store Adapter — Supabase Postgres primary with automatic local JSON fallback.
Allows multi-instance Cloud Run deployments to share state cleanly once
`migrations/phase2_stateless_tables.sql` has been executed in Supabase SQL Editor.
"""

from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Any, Dict, List, Optional


def _get_sb():
    try:
        from src.database.supabase_client import supabase_manager
        return supabase_manager.get_admin_client()
    except Exception:
        return None


def _read_local_list(path: str) -> List[Dict[str, Any]]:
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            pass
    return []


def _write_local_list(path: str, items: List[Dict[str, Any]]) -> None:
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(items, f, indent=2)
    except Exception:
        pass


def insert_conversation(record: Dict[str, Any], fallback_path: str = "conversation_sessions.json") -> None:
    sb = _get_sb()
    if sb is not None:
        try:
            sb.table("conversation_sessions").insert({
                "id": record.get("id"),
                "tenant_id": record.get("tenant_id"),
                "user_id": record.get("user_id"),
                "session_date": record.get("date"),
                "mode": record.get("mode", "voice"),
                "query": record.get("query", ""),
                "answer": record.get("answer", ""),
                "citations": record.get("citations", []),
                "created_at": record.get("created_at") or datetime.utcnow().isoformat(),
            }).execute()
            return
        except Exception:
            pass
    items = _read_local_list(fallback_path)
    items.append(record)
    if len(items) > 2000:
        items = items[-2000:]
    _write_local_list(fallback_path, items)


def insert_latency_event(record: Dict[str, Any], fallback_path: str = "latency_metrics.json") -> None:
    sb = _get_sb()
    if sb is not None:
        try:
            sb.table("latency_metrics").insert({
                "stage": record.get("stage"),
                "user_id": record.get("user_id", "voice_test"),
                "duration_ms": float(record.get("duration_ms") or 0),
                "meta": record.get("meta") or {},
                "created_at": record.get("created_at") or datetime.utcnow().isoformat(),
            }).execute()
            return
        except Exception:
            pass
    items = _read_local_list(fallback_path)
    items.append(record)
    if len(items) > 500:
        items = items[-500:]
    _write_local_list(fallback_path, items)


def bump_counter(counter_key: str, fallback_path: str) -> Optional[Dict[str, Any]]:
    sb = _get_sb()
    today_str = datetime.utcnow().strftime("%Y-%m-%d")
    if sb is not None:
        try:
            r = sb.table("site_counters").select("*").eq("counter_key", counter_key).limit(1).execute()
            if r.data:
                row = r.data[0]
                is_same_day = str(row.get("counter_date") or "") == today_str
                new_total = int(row.get("total") or 0) + 1
                new_today = (int(row.get("today") or 0) + 1) if is_same_day else 1
                sb.table("site_counters").update({
                    "total": new_total,
                    "today": new_today,
                    "counter_date": today_str,
                    "last_updated": datetime.utcnow().isoformat(),
                }).eq("counter_key", counter_key).execute()
                return {"total": new_total, "today": new_today, "date": today_str}
        except Exception:
            pass
    return None
