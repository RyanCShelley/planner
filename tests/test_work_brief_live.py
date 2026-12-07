"""Work brief against a real local Supabase with migrations applied (CI runs this after `supabase start`).

Teamwork itself is faked (no real key in CI); the database, column grants and row-level security are real.
Skipped unless HELM_LIVE_SUPABASE=1 and the local stack's URL and keys are in the environment."""

import os
import secrets
from datetime import datetime

import httpx
import pytest
from fastapi.testclient import TestClient

import api.index as api

pytestmark = pytest.mark.skipif(os.environ.get("HELM_LIVE_SUPABASE") != "1", reason="needs a local Supabase (CI)")

SITE = "smamarketing.teamwork.com"
ME = 157449
REAL_GET = httpx.get


def _h(token: str | None = None) -> dict:
    h = {"apikey": os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


def _rest(path: str) -> str:
    return f"{os.environ['SUPABASE_URL']}/rest/v1{path}"


def sign_up() -> tuple[str, str]:
    r = httpx.post(f"{os.environ['SUPABASE_URL']}/auth/v1/signup", headers=_h(),
                   json={"email": f"brief{secrets.token_hex(4)}@test.local", "password": "pw-" + secrets.token_hex(8)})
    r.raise_for_status()
    body = r.json()
    return body["user"]["id"], body["access_token"]


class Resp:
    def __init__(self, status, body):
        self.status_code, self._body, self.is_success = status, body, status < 400

    def json(self):
        return self._body


def fake_teamwork(url, params=None, auth=None, **kwargs):
    if not str(url).startswith("https://"):  # the local Supabase: real request
        return REAL_GET(url, params=params, auth=auth, **kwargs)
    assert url.startswith(f"https://{SITE}/") and auth == ("tw-key-123456", "x")
    if url.endswith("/me.json"):
        return Resp(200, {"person": {"id": ME, "firstName": "Ryan", "lastName": "Shelley", "userName": "rshelley"}})
    if url.endswith("/tasks.json"):
        today = datetime.now(api.TZ).date().isoformat()
        return Resp(200, {"tasks": [{"id": 1, "name": "Growth Actions Report", "dueDate": today, "tasklistId": 10}],
                          "included": {"tasklists": {"10": {"id": 10, "projectId": 5}}, "projects": {"5": {"id": 5, "name": "OrganicIQ"}}}})
    if url.endswith("/comments.json"):
        return Resp(200, {"comments": [{"id": 9, "htmlBody": f'<a href="/app/people/{ME}">@Ryan</a> please look',
                                        "postedBy": {"id": 2}, "object": {"id": 1, "type": "tasks"}}],
                          "included": {"users": {"2": {"id": 2, "firstName": "Jess"}}}})
    return Resp(200, {"messages": []})


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setattr(api.httpx, "get", fake_teamwork)  # Teamwork calls are faked; the local Supabase is real
    monkeypatch.setenv("CRON_SECRET", "live-secret")
    monkeypatch.setattr(api, "brief_run_due", lambda now, force=False: True)  # any day, any hour
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: "Growth Actions Report is due today; Jess asked you to look.")
    return TestClient(api.app)


def test_key_is_server_only_and_brief_is_private(live):
    # The disabled user (switched off below) must be skipped by the scheduled run; the other gets a brief.
    uid, token = sign_up()
    other_uid, other = sign_up()

    r = live.post("/api/teamwork/connect", json={"site": f"https://{SITE}/app/home", "api_key": "tw-key-123456"},
                  headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert r.json() == {"site": SITE, "name": "Ryan Shelley"}

    # The browser sees the connection, never the key.
    ok = httpx.get(_rest("/work_brief_settings"), params={"select": "site,enabled,teamwork_name"}, headers=_h(token))
    assert ok.json() == [{"site": SITE, "enabled": True, "teamwork_name": "Ryan Shelley"}]
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "api_key"}, headers=_h(token)).status_code in (401, 403)
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "*"}, headers=_h(token)).status_code in (401, 403)
    # It can flip the switch but not change the key or site.
    assert httpx.patch(_rest(f"/work_brief_settings?user_id=eq.{uid}"), json={"api_key": "x"}, headers=_h(token)).status_code in (401, 403)
    assert httpx.patch(_rest(f"/work_brief_settings?user_id=eq.{uid}"), json={"enabled": False}, headers=_h(token)).is_success
    # Someone else sees nothing.
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "site"}, headers=_h(other)).json() == []

    # Make the brief now (works any day).
    r = live.post("/api/teamwork/brief", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    brief = httpx.get(_rest("/daily_briefs"), params={"select": "summary,tasks,mentions,error"}, headers=_h(token)).json()
    assert len(brief) == 1 and brief[0]["error"] is None
    assert brief[0]["summary"].startswith("Growth Actions Report is due today")
    assert brief[0]["tasks"][0]["project"] == "OrganicIQ" and brief[0]["mentions"][0]["from"] == "Jess"
    # Remaking replaces today's row instead of adding one.
    live.post("/api/teamwork/brief", headers={"Authorization": f"Bearer {token}"})
    assert len(httpx.get(_rest("/daily_briefs"), params={"select": "id"}, headers=_h(token)).json()) == 1
    # Private, and read-only from the browser.
    assert httpx.get(_rest("/daily_briefs"), params={"select": "id"}, headers=_h(other)).json() == []
    assert httpx.post(_rest("/daily_briefs"), json={"user_id": uid, "day": "2026-01-01"}, headers=_h(token)).status_code in (401, 403)

    # The scheduled run skips people who switched it off and makes it for those who didn't.
    live.post("/api/teamwork/connect", json={"site": SITE, "api_key": "tw-key-123456"},
              headers={"Authorization": f"Bearer {other}"})
    r = live.get("/api/cron/work-brief", headers={"Authorization": "Bearer live-secret"})
    assert r.status_code == 200, r.text
    assert len(httpx.get(_rest("/daily_briefs"), params={"select": "id"}, headers=_h(other)).json()) == 1
    # A second run the same morning makes nothing new for them.
    again = live.get("/api/cron/work-brief", headers={"Authorization": "Bearer live-secret"}).json()
    mine = httpx.get(_rest("/daily_briefs"), params={"select": "user_id"}, headers=_h(other)).json()
    assert len(mine) == 1 and again["failed"] == 0

    # Disconnect removes the key row.
    assert httpx.delete(_rest(f"/work_brief_settings?user_id=eq.{uid}"), headers=_h(token)).is_success
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "site"}, headers=_h(token)).json() == []
