"""Teamwork connection against a real local Supabase with migrations applied (CI runs this after `supabase start`).

Teamwork itself is faked (no real key in CI); the database, column grants and row-level security are real.
Skipped unless HELM_LIVE_SUPABASE=1 and the local stack's URL and keys are in the environment."""

import os
import secrets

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
                   json={"email": f"tw{secrets.token_hex(4)}@test.local", "password": "pw-" + secrets.token_hex(8)})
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
    raise AssertionError(f"unexpected Teamwork call {url}")


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setattr(api.httpx, "get", fake_teamwork)  # Teamwork calls are faked; the local Supabase is real
    return TestClient(api.app)


def test_key_is_server_only(live):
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
    # It can't change the key or site.
    assert httpx.patch(_rest(f"/work_brief_settings?user_id=eq.{uid}"), json={"api_key": "x"}, headers=_h(token)).status_code in (401, 403)
    # Someone else sees nothing.
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "site"}, headers=_h(other)).json() == []

    # Disconnect removes the key row.
    assert httpx.delete(_rest(f"/work_brief_settings?user_id=eq.{uid}"), headers=_h(token)).is_success
    assert httpx.get(_rest("/work_brief_settings"), params={"select": "site"}, headers=_h(token)).json() == []
