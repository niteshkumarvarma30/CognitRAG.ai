import os
import re
import html
import requests
from typing import Dict, List, Optional
from src.database.supabase_client import supabase_manager
from src.api.routes import background_ingestion_pipeline, get_tenant_uuid

GRAPH_BASE = "https://graph.microsoft.com/v1.0"
TOKEN_URL_TEMPLATE = "https://login.microsoftonline.com/{tenant}/oauth2/v2.0/token"
MSTEAMS_SCOPES = (
    "User.Read offline_access Team.ReadBasic.All "
    "Channel.ReadBasic.All ChannelMessage.Read.All Chat.Read"
)


def _strip_html(raw: str) -> str:
    if not raw:
        return ""
    cleaned = re.sub(r"<br\s*/?>", "\n", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"</p>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", "", cleaned)
    return html.unescape(cleaned).strip()


def refresh_msteams_token(tenant_uuid: str, refresh_token: str) -> Optional[str]:
    """Uses Microsoft OAuth refresh_token to mint a fresh Graph access_token."""
    client_id = os.environ.get("MSTEAMS_CLIENT_ID")
    client_secret = os.environ.get("MSTEAMS_CLIENT_SECRET")
    ms_tenant = os.environ.get("MSTEAMS_TENANT_ID", "common")
    if not client_id or not client_secret or not refresh_token:
        return None

    try:
        resp = requests.post(
            TOKEN_URL_TEMPLATE.format(tenant=ms_tenant),
            data={
                "client_id": client_id,
                "client_secret": client_secret,
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
                "scope": MSTEAMS_SCOPES,
            },
            timeout=15,
        )
        if resp.status_code != 200:
            print("MS Teams token refresh failed:", resp.status_code, resp.text[:300])
            return None

        data = resp.json()
        new_access = data.get("access_token")
        new_refresh = data.get("refresh_token") or refresh_token
        if not new_access:
            return None

        admin_db = supabase_manager.get_admin_client()
        upd = {"access_token": new_access}
        if new_refresh:
            upd["refresh_token"] = new_refresh
        try:
            admin_db.table("tenant_integrations").update(upd).eq(
                "tenant_id", tenant_uuid
            ).eq("integration_type", "msteams").execute()
        except Exception:
            # If refresh_token column isn't present in this DB, still update access_token
            admin_db.table("tenant_integrations").update(
                {"access_token": new_access}
            ).eq("tenant_id", tenant_uuid).eq("integration_type", "msteams").execute()

        return new_access
    except Exception as e:
        print("MS Teams refresh error:", e)
        return None


class MSTeamsCrawler:
    def __init__(self, tenant_id: str):
        self.tenant_id = tenant_id
        self.uuid_tenant = get_tenant_uuid(tenant_id)
        self.admin_db = supabase_manager.get_admin_client()
        self.token, self.refresh_token = self._load_tokens()
        self.headers = {"Authorization": f"Bearer {self.token}"}

    def _load_tokens(self):
        try:
            resp = (
                self.admin_db.table("tenant_integrations")
                .select("access_token, refresh_token")
                .eq("tenant_id", self.uuid_tenant)
                .eq("integration_type", "msteams")
                .execute()
            )
        except Exception:
            resp = (
                self.admin_db.table("tenant_integrations")
                .select("access_token")
                .eq("tenant_id", self.uuid_tenant)
                .eq("integration_type", "msteams")
                .execute()
            )
        if not resp.data:
            raise ValueError(f"No Microsoft Teams integration found for tenant {self.uuid_tenant}")
        row = resp.data[0]
        return row.get("access_token") or "", row.get("refresh_token") or ""

    def _graph_get(self, url: str, params: Optional[Dict] = None) -> Optional[Dict]:
        resp = requests.get(url, headers=self.headers, params=params, timeout=15)
        if resp.status_code == 401 and self.refresh_token:
            new_token = refresh_msteams_token(self.uuid_tenant, self.refresh_token)
            if new_token:
                self.token = new_token
                self.headers = {"Authorization": f"Bearer {self.token}"}
                resp = requests.get(url, headers=self.headers, params=params, timeout=15)
        if resp.status_code != 200:
            print(f"MS Graph GET failed ({resp.status_code}): {url} -> {resp.text[:250]}")
            return None
        return resp.json()

    def get_teams_and_channels(self) -> List[Dict]:
        """Lists all joined Teams and their channels."""
        teams_data = self._graph_get(f"{GRAPH_BASE}/me/joinedTeams")
        if not teams_data:
            return []

        results: List[Dict] = []
        for team in teams_data.get("value", []):
            team_id = team.get("id")
            team_name = team.get("displayName") or "Team"
            if not team_id:
                continue
            ch_data = self._graph_get(f"{GRAPH_BASE}/teams/{team_id}/channels")
            for ch in (ch_data or {}).get("value", []):
                ch_id = ch.get("id")
                if not ch_id:
                    continue
                membership = str(ch.get("membershipType") or "standard").lower()
                results.append({
                    "id": f"{team_id}__{ch_id}",
                    "team_id": team_id,
                    "team_name": team_name,
                    "channel_id": ch_id,
                    "name": f"{team_name} / #{ch.get('displayName') or 'channel'}",
                    "description": ch.get("description") or "",
                    "is_private": membership == "private",
                })
        return results

    def fetch_channel_messages(self, team_id: str, channel_id: str, top: int = 50) -> List[Dict]:
        data = self._graph_get(
            f"{GRAPH_BASE}/teams/{team_id}/channels/{channel_id}/messages",
            params={"$top": top},
        )
        return (data or {}).get("value", [])

    def fetch_message_replies(self, team_id: str, channel_id: str, message_id: str) -> List[Dict]:
        data = self._graph_get(
            f"{GRAPH_BASE}/teams/{team_id}/channels/{channel_id}/messages/{message_id}/replies"
        )
        return (data or {}).get("value", [])

    def _format_msg(self, msg: Dict) -> str:
        author = ((msg.get("from") or {}).get("user") or {}).get("displayName") or "Unknown User"
        body_html = (msg.get("body") or {}).get("content") or ""
        text = _strip_html(body_html)
        return f"**{author}**: {text}" if text else ""

    def crawl_and_ingest(self, background_tasks, selected_channel_key: Optional[str] = None) -> int:
        """Crawls accessible Teams channels (or one selected channel) and queues ingestion."""
        channels = self.get_teams_and_channels()
        if selected_channel_key:
            channels = [c for c in channels if c["id"] == selected_channel_key]

        queued_count = 0
        db = supabase_manager.get_admin_client()

        for ch in channels:
            team_id = ch["team_id"]
            channel_id = ch["channel_id"]
            team_name = ch["team_name"]
            ch_label = ch["name"]
            is_private = ch.get("is_private", False)
            acl_tag = "admin" if is_private else "public"

            messages = self.fetch_channel_messages(team_id, channel_id, top=50)
            for msg in messages:
                msg_id = msg.get("id")
                if not msg_id:
                    continue
                if msg.get("deletedDateTime"):
                    continue

                root_line = self._format_msg(msg)
                replies = self.fetch_message_replies(team_id, channel_id, msg_id)
                reply_lines = [self._format_msg(r) for r in replies]
                reply_lines = [ln for ln in reply_lines if ln]

                if not root_line and not reply_lines:
                    continue
                # Skip very short standalone pings with no replies
                if not reply_lines and len(root_line) < 40:
                    continue

                lines = [
                    f"# Microsoft Teams Conversation in {ch_label}",
                    f"Team: {team_name} | Visibility: {'Private' if is_private else 'Public'} ({acl_tag})",
                ]
                if root_line:
                    lines.append(root_line)
                lines.extend(reply_lines)

                markdown_content = "\n\n".join(lines)
                safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", ch_label)[:60]
                doc_title = f"msteams/{safe_name}/msg_{msg_id}.md"
                file_bytes = markdown_content.encode("utf-8")

                db_resp = db.table("documents").insert({
                    "tenant_id": self.uuid_tenant,
                    "filename": doc_title,
                    "source_type": "msteams",
                    "acl_level": acl_tag,
                    "status": "pending",
                }).execute()

                if not db_resp.data:
                    continue
                document_id = db_resp.data[0]["id"]
                web_url = msg.get("webUrl") or ""
                background_tasks.add_task(
                    background_ingestion_pipeline,
                    file_bytes,
                    doc_title,
                    self.uuid_tenant,
                    document_id,
                    "msteams",
                    web_url,
                )
                queued_count += 1

        return queued_count
