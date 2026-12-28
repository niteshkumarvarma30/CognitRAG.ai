"""
Server-side ACL & permission resolver for Cognitrag.

In production, the backend NEVER trusts client-sent `user_permissions`.
Instead, when an Authorization: Bearer <token> header is provided, this module:
1. Verifies the Clerk JWT (using CLERK_ISSUER_URL JWKS when configured).
2. Resolves the user's role from `tenants.owner_user_id` or `workspace_members`.
3. Resolves external identity tags (e.g. `slack:<external_id>`) from `external_identities`.
4. Resolves explicit channel/source grants from `source_access_grants`.
5. Returns server-derived `allowed_entities` (fail-closed: `[]` if unauthorized).

Local dev compatibility:
- When NO Authorization header is present AND `ENV != "production"`, it falls back
  to the client-provided `fallback_permissions` so local Extension testing keeps working.
- In production (`ENV == "production"`), missing/invalid auth fails closed (`[]`).
"""
from __future__ import annotations

import logging
import os
from typing import List, Optional

import jwt
from fastapi import Request
from jwt import PyJWKClient

logger = logging.getLogger(__name__)

_ADMIN_ROLES = {"owner", "admin", "exec", "lead"}

_CLERK_ISSUER = os.environ.get("CLERK_ISSUER_URL")
_JWKS_CLIENT = (
    PyJWKClient(f"{_CLERK_ISSUER.rstrip('/')}/.well-known/jwks.json")
    if _CLERK_ISSUER
    else None
)


def _is_production() -> bool:
    return os.environ.get("ENV", "development").strip().lower() == "production"


def _extract_bearer_token(request: Optional[Request]) -> Optional[str]:
    if request is None:
        return None
    auth = request.headers.get("authorization") or request.headers.get("Authorization")
    if not auth:
        return None
    parts = auth.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def verify_clerk_user_id(token: str) -> Optional[str]:
    """Return verified Clerk user_id (`sub`) or None if invalid/unverifiable."""
    if not token:
        return None

    # Local dev bypass when CLERK_ISSUER_URL is not configured and token is a plain user ID.
    if not _is_production() and not _JWKS_CLIENT and "." not in token:
        return token

    if not _JWKS_CLIENT:
        logger.warning("CLERK_ISSUER_URL is not configured; cannot verify JWT.")
        return None

    try:
        signing_key = _JWKS_CLIENT.get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=_CLERK_ISSUER,
        )
        return payload.get("sub")
    except Exception as exc:
        logger.warning("JWT verification failed: %s", exc)
        return None


def resolve_user_permissions_from_db(tenant_id: str, user_id: str) -> List[str]:
    """
    Resolve allowed_entities from Supabase for an authenticated `(tenant_id, user_id)`.
    Fail-closed: returns `[]` if user is not an owner or member of the workspace.
    """
    from src.database.supabase_client import supabase_manager

    try:
        admin_db = supabase_manager.get_admin_client()
    except Exception as exc:
        logger.error("Failed to initialize Supabase admin client for ACL lookup: %s", exc)
        return []

    is_member = False
    is_admin = False

    # 1. Check workspace ownership in `tenants`
    try:
        t_res = (
            admin_db.table("tenants")
            .select("owner_user_id")
            .eq("id", tenant_id)
            .limit(1)
            .execute()
        )
        if t_res.data and t_res.data[0].get("owner_user_id") == user_id:
            is_member = True
            is_admin = True
    except Exception as exc:
        logger.warning("ACL lookup error on tenants: %s", exc)

    # 2. Check role in `workspace_members`
    if not is_admin:
        try:
            m_res = (
                admin_db.table("workspace_members")
                .select("role")
                .eq("tenant_id", tenant_id)
                .eq("user_id", user_id)
                .limit(1)
                .execute()
            )
            if m_res.data:
                is_member = True
                role = str(m_res.data[0].get("role") or "member").strip().lower()
                if role in _ADMIN_ROLES:
                    is_admin = True
        except Exception as exc:
            logger.warning("ACL lookup error on workspace_members: %s", exc)

    if not is_member:
        return []

    perms = ["public"]
    if is_admin:
        perms.append("admin")

    # 3. Attach linked external identities (e.g. `slack:U12345`)
    try:
        ext_res = (
            admin_db.table("external_identities")
            .select("provider, external_id")
            .eq("tenant_id", tenant_id)
            .eq("user_id", user_id)
            .execute()
        )
        for row in ext_res.data or []:
            provider = str(row.get("provider") or "").strip().lower()
            ext_id = str(row.get("external_id") or "").strip()
            if provider and ext_id:
                tag = f"{provider}:{ext_id}"
                if tag not in perms:
                    perms.append(tag)
    except Exception as exc:
        logger.warning("ACL lookup error on external_identities: %s", exc)

    # 4. Attach explicit source/channel grants if present
    try:
        g_res = (
            admin_db.table("source_access_grants")
            .select("source_type, source_native_id, is_private, allowed_member_ids, audience_mode, display_name")
            .eq("tenant_id", tenant_id)
            .execute()
        )
        for row in g_res.data or []:
            allowed_members = row.get("allowed_member_ids") or []
            if not isinstance(allowed_members, list):
                allowed_members = []
            audience_mode = str(row.get("audience_mode") or "").strip().lower()
            is_public_grant = (not row.get("is_private")) or audience_mode == "public"
            user_explicitly_allowed = user_id in allowed_members or any(p in allowed_members for p in perms)

            if is_public_grant or is_admin or user_explicitly_allowed:
                source_type = str(row.get("source_type") or "").strip().lower()
                native_id = str(row.get("source_native_id") or "").strip()
                display_name = str(row.get("display_name") or "").strip()
                if native_id:
                    tag = f"{source_type}:{native_id}" if source_type else native_id
                    if tag not in perms:
                        perms.append(tag)
                if display_name and display_name not in perms:
                    perms.append(display_name)
    except Exception as exc:
        logger.warning("ACL lookup error on source_access_grants: %s", exc)

    return perms


def resolve_request_permissions(
    request: Optional[Request],
    tenant_id: str,
    fallback_permissions: Optional[List[str]] = None,
) -> tuple[str, List[str], str]:
    """
    Resolve `(user_id, allowed_entities, source)` for an incoming API request.

    Returns:
      - `user_id`: verified Clerk user ID (or `"dev_local_user"` in dev fallback)
      - `allowed_entities`: server-derived permissions list (never client-trusted when authed)
      - `source`: `"server_acl"` | `"dev_fallback"` | `"fail_closed"`
    """
    token = _extract_bearer_token(request)

    if token:
        user_id = verify_clerk_user_id(token)
        if not user_id:
            return "anonymous", [], "fail_closed"
        perms = resolve_user_permissions_from_db(tenant_id=tenant_id, user_id=user_id)
        return user_id, perms, "server_acl"

    # No Authorization header present
    if _is_production():
        return "anonymous", [], "fail_closed"

    return "dev_local_user", list(fallback_permissions or ["public"]), "dev_fallback"
