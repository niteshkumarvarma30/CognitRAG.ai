"""
Async Ingestion Queue with bounded worker pool, exponential backoff retry,
live job status tracking, and pluggable Google Cloud Pub/Sub backend.

Set QUEUE_BACKEND=pubsub (and PUBSUB_TOPIC) in production to offload heavy
Slack/GitHub/Jira/Notion syncs to a dedicated Cloud Run Worker on GCP credits.
"""

from __future__ import annotations

import concurrent.futures
import json
import logging
import os
import threading
import time
import uuid
from datetime import datetime
from typing import Any, Callable, Dict, Optional

from src.scaling.cache_and_limits import query_cache

logger = logging.getLogger(__name__)


class IngestionQueueManager:
    def __init__(self, max_workers: int = 2, max_retries: int = 2):
        self.backend = os.getenv("QUEUE_BACKEND", "local").strip().lower()
        self.pubsub_topic = os.getenv("PUBSUB_TOPIC", "").strip()
        self.max_retries = max_retries
        self._executor = concurrent.futures.ThreadPoolExecutor(max_workers=max_workers)
        self._lock = threading.Lock()
        self._jobs: Dict[str, Dict[str, Any]] = {}

    def enqueue(
        self,
        tenant_id: str,
        source: str,
        fn: Callable[[], Any],
        payload_meta: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        job_id = str(uuid.uuid4())
        job = {
            "job_id": job_id,
            "tenant_id": tenant_id,
            "source": source,
            "backend": self.backend,
            "status": "queued",
            "attempts": 0,
            "error": None,
            "created_at": datetime.utcnow().isoformat(),
            "updated_at": datetime.utcnow().isoformat(),
            "meta": payload_meta or {},
        }
        with self._lock:
            self._jobs[job_id] = job
            # Keep latest 200 jobs in memory
            if len(self._jobs) > 200:
                oldest_key = next(iter(self._jobs))
                self._jobs.pop(oldest_key, None)

        if self.backend == "pubsub" and self.pubsub_topic:
            self._publish_pubsub(job)
        else:
            self._executor.submit(self._run_with_retry, job_id, tenant_id, fn)

        return dict(job)

    def _publish_pubsub(self, job: Dict[str, Any]) -> None:
        try:
            from google.cloud import pubsub_v1

            publisher = pubsub_v1.PublisherClient()
            data = json.dumps(job).encode("utf-8")
            publisher.publish(self.pubsub_topic, data)
            logger.info(f"[Queue/PubSub] Published job {job['job_id']} to {self.pubsub_topic}")
        except Exception as exc:
            logger.warning(f"[Queue/PubSub] Publish failed ({exc}); keeping local status failed.")
            with self._lock:
                self._jobs[job["job_id"]]["status"] = "failed"
                self._jobs[job["job_id"]]["error"] = str(exc)[:160]
                self._jobs[job["job_id"]]["updated_at"] = datetime.utcnow().isoformat()

    def _run_with_retry(self, job_id: str, tenant_id: str, fn: Callable[[], Any]) -> None:
        for attempt in range(1, self.max_retries + 2):
            with self._lock:
                if job_id not in self._jobs:
                    return
                self._jobs[job_id]["status"] = "running"
                self._jobs[job_id]["attempts"] = attempt
                self._jobs[job_id]["updated_at"] = datetime.utcnow().isoformat()
            try:
                fn()
                # Invalidate tenant query cache so newly synced data is searchable right away
                query_cache.invalidate_tenant(tenant_id)
                with self._lock:
                    self._jobs[job_id]["status"] = "done"
                    self._jobs[job_id]["error"] = None
                    self._jobs[job_id]["updated_at"] = datetime.utcnow().isoformat()
                return
            except Exception as exc:
                err_msg = str(exc)[:200]
                logger.warning(f"[Queue] Job {job_id} attempt {attempt} failed: {err_msg}")
                if attempt <= self.max_retries:
                    time.sleep(1.5 * (2 ** (attempt - 1)))  # Exponential backoff: 1.5s, 3.0s
                else:
                    with self._lock:
                        self._jobs[job_id]["status"] = "failed"
                        self._jobs[job_id]["error"] = err_msg
                        self._jobs[job_id]["updated_at"] = datetime.utcnow().isoformat()

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            j = self._jobs.get(job_id)
            return dict(j) if j else None

    def stats(self) -> Dict[str, Any]:
        with self._lock:
            counts = {"queued": 0, "running": 0, "done": 0, "failed": 0}
            for j in self._jobs.values():
                st = j.get("status", "queued")
                counts[st] = counts.get(st, 0) + 1
            return {
                "backend": self.backend,
                "pubsub_configured": bool(self.pubsub_topic),
                "total_jobs": len(self._jobs),
                **counts,
            }


ingestion_queue = IngestionQueueManager(max_workers=2, max_retries=2)
