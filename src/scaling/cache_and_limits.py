"""
Tenant-Isolated TTL Query Cache (Cache-Aside) + Sliding-Window Rate Limiter.
Strictly zero cross-tenant or cross-permission data leaks:
  key = (tenant_id, sha256(sorted(user_permissions)), normalized_query)
Negative answers ("could not find") are NEVER cached so newly synced data shows up immediately.
"""

from __future__ import annotations

import hashlib
import threading
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple


class TenantQueryCache:
    def __init__(self, ttl_seconds: int = 900, max_entries: int = 1000):
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._lock = threading.Lock()
        self._store: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        self._hits = 0
        self._misses = 0
        self._invalidations = 0

    @staticmethod
    def _make_key(tenant_id: str, permissions: List[str], query: str) -> str:
        perms = ",".join(sorted({str(p).strip().lower() for p in (permissions or ["public"])}))
        perms_hash = hashlib.sha256(perms.encode("utf-8")).hexdigest()[:12]
        norm_q = " ".join((query or "").lower().strip().split())
        q_hash = hashlib.sha256(norm_q.encode("utf-8")).hexdigest()[:20]
        return f"{tenant_id}|{perms_hash}|{q_hash}"

    def get(self, tenant_id: str, permissions: List[str], query: str) -> Optional[Dict[str, Any]]:
        key = self._make_key(tenant_id, permissions, query)
        now = time.time()
        with self._lock:
            entry = self._store.get(key)
            if not entry:
                self._misses += 1
                return None
            exp, payload = entry
            if now >= exp:
                self._store.pop(key, None)
                self._misses += 1
                return None
            self._hits += 1
            return payload

    def set(self, tenant_id: str, permissions: List[str], query: str, payload: Dict[str, Any]) -> None:
        answer = str(payload.get("answer") or "").lower()
        # Never cache negative/empty/rate-limit answers
        if not answer or "could not find" in answer or "nahi mila" in answer or "nahi mili" in answer or "rate-limited" in answer:
            return
        key = self._make_key(tenant_id, permissions, query)
        exp = time.time() + self.ttl_seconds
        with self._lock:
            if len(self._store) >= self.max_entries:
                # Evict oldest expiring entries
                oldest = sorted(self._store.items(), key=lambda kv: kv[1][0])[: max(1, self.max_entries // 10)]
                for k, _ in oldest:
                    self._store.pop(k, None)
            self._store[key] = (exp, payload)

    def invalidate_tenant(self, tenant_id: str) -> int:
        prefix = f"{tenant_id}|"
        with self._lock:
            to_del = [k for k in self._store if k.startswith(prefix)]
            for k in to_del:
                self._store.pop(k, None)
            self._invalidations += len(to_del)
            return len(to_del)

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            total = self._hits + self._misses
            return {
                "entries": len(self._store),
                "hits": self._hits,
                "misses": self._misses,
                "hit_rate_pct": round((self._hits / total) * 100, 1) if total > 0 else 0.0,
                "invalidations": self._invalidations,
                "ttl_seconds": self.ttl_seconds,
            }


class SlidingWindowRateLimiter:
    def __init__(self, user_per_min: int = 30, tenant_per_min: int = 120):
        self.user_per_min = user_per_min
        self.tenant_per_min = tenant_per_min
        self._lock = threading.Lock()
        self._user_hits: Dict[str, Deque[float]] = {}
        self._tenant_hits: Dict[str, Deque[float]] = {}
        self._blocked = 0

    def _prune(self, dq: Deque[float], cutoff: float) -> None:
        while dq and dq[0] < cutoff:
            dq.popleft()

    def allow(self, tenant_id: str, user_id: str) -> Tuple[bool, str]:
        now = time.time()
        cutoff = now - 60.0
        ukey = f"{tenant_id}:{user_id or 'anon'}"
        with self._lock:
            udq = self._user_hits.setdefault(ukey, deque())
            tdq = self._tenant_hits.setdefault(tenant_id, deque())
            self._prune(udq, cutoff)
            self._prune(tdq, cutoff)
            if len(udq) >= self.user_per_min:
                self._blocked += 1
                return False, f"User rate limit exceeded ({self.user_per_min}/min). Please wait a few seconds."
            if len(tdq) >= self.tenant_per_min:
                self._blocked += 1
                return False, f"Workspace rate limit exceeded ({self.tenant_per_min}/min). Please wait a few seconds."
            udq.append(now)
            tdq.append(now)
            return True, ""

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "user_limit_per_min": self.user_per_min,
                "tenant_limit_per_min": self.tenant_per_min,
                "blocked_requests": self._blocked,
                "active_users_tracked": len(self._user_hits),
                "active_tenants_tracked": len(self._tenant_hits),
            }


# Shared module singletons
query_cache = TenantQueryCache(ttl_seconds=900, max_entries=1000)
rate_limiter = SlidingWindowRateLimiter(user_per_min=30, tenant_per_min=120)
