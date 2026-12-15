"""Teamwork connection: the site check, reading who the key belongs to, and the connect endpoint.

The weekday work brief was removed on 2026-12-15; the key stays for sending work tasks to Teamwork."""


import pytest
from fastapi.testclient import TestClient

import api.index as api

client = TestClient(api.app)
SITE = "smamarketing.teamwork.com"
ME = 157449

def test_site_is_normalised_and_limited_to_teamwork():
    assert api.teamwork_site("https://SMAmarketing.teamwork.com/app/home") == SITE
    assert api.teamwork_site("acme.eu.teamwork.com") == "acme.eu.teamwork.com"
    for bad in ["evil.com", "teamwork.com.evil.com", "http://169.254.169.254", "a.teamwork.com@evil.com", ""]:
        with pytest.raises(api.HTTPException):
            api.teamwork_site(bad)


class FakeResponse:
    def __init__(self, status, body):
        self.status_code, self._body = status, body
        self.is_success = status < 400

    def json(self):
        return self._body


def test_rejected_key_is_a_plain_message(monkeypatch):
    monkeypatch.setattr(api.httpx, "get", lambda *a, **k: FakeResponse(401, {}))
    with pytest.raises(api.TeamworkError, match="didn't accept the API key"):
        api.teamwork_me(SITE, "bad")


def test_me_reads_the_person(monkeypatch):
    body = {"person": {"id": ME, "firstName": "Ryan", "lastName": "Shelley", "userName": "rshelley"}}
    monkeypatch.setattr(api.httpx, "get", lambda *a, **k: FakeResponse(200, body))
    assert api.teamwork_me(SITE, "k") == {"id": ME, "name": "Ryan Shelley", "handle": "rshelley"}


def test_connect_rejects_non_teamwork_hosts(monkeypatch):
    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1", "email": "ryan@test.local"})
    r = client.post("/api/teamwork/connect", json={"site": "evil.example.com", "api_key": "abcdefgh"},
                    headers={"Authorization": "Bearer t"})
    assert r.status_code == 422


def test_the_work_brief_is_gone():
    assert "get_work_brief" not in api.MCP_TOOLS
    paths = {r.path for r in api.app.routes}
    assert "/api/cron/work-brief" not in paths and "/api/teamwork/brief" not in paths
