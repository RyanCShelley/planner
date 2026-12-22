"""Helm MCP against a real local Supabase with migrations applied (CI runs this after `supabase start`).

Signs a user in through Supabase's OAuth 2.1 server exactly as Claude does (dynamic registration, PKCE,
consent), then drives every tool through /api/mcp with that token, so row-level security is the real one.
Skipped unless HELM_LIVE_SUPABASE=1 and the local stack's URL and keys are in the environment."""

import base64
import hashlib
import json
import os
import secrets
import urllib.parse as up

import httpx
import pytest
from fastapi.testclient import TestClient

pytestmark = pytest.mark.skipif(os.environ.get("HELM_LIVE_SUPABASE") != "1", reason="needs a local Supabase (CI)")

REDIRECT = "https://claude.ai/api/mcp/auth_callback"


def _auth() -> str:
    return f"{os.environ['SUPABASE_URL']}/auth/v1"


def _h(token: str | None = None) -> dict:
    h = {"apikey": os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


def sign_up() -> tuple[str, str]:
    email = f"mcp{secrets.token_hex(4)}@test.local"
    r = httpx.post(f"{_auth()}/signup", json={"email": email, "password": "pw-" + secrets.token_hex(8)}, headers=_h())
    r.raise_for_status()
    return email, r.json()["access_token"]


def oauth_token(session_token: str) -> str:
    """What Claude does on Connect: register, authorize with PKCE, consent as the user, exchange the code."""
    reg = httpx.post(f"{_auth()}/oauth/clients/register", headers=_h(), json={
        "client_name": "Claude", "redirect_uris": [REDIRECT], "token_endpoint_auth_method": "none",
        "grant_types": ["authorization_code", "refresh_token"], "response_types": ["code"]})
    assert reg.status_code == 201, reg.text
    client_id = reg.json()["client_id"]
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    auth = httpx.get(f"{_auth()}/oauth/authorize", headers=_h(), params={
        "response_type": "code", "client_id": client_id, "redirect_uri": REDIRECT, "state": "s1",
        "code_challenge": challenge, "code_challenge_method": "S256", "scope": "email offline_access",
        "resource": "http://testserver/api/mcp"})
    assert auth.status_code == 302 and "/oauth/consent?authorization_id=" in auth.headers["location"]
    authorization_id = up.parse_qs(up.urlsplit(auth.headers["location"]).query)["authorization_id"][0]
    details = httpx.get(f"{_auth()}/oauth/authorizations/{authorization_id}", headers=_h(session_token))
    assert details.json()["client"]["name"] == "Claude"
    consent = httpx.post(f"{_auth()}/oauth/authorizations/{authorization_id}/consent", headers=_h(session_token),
                         json={"action": "approve"})
    code = up.parse_qs(up.urlsplit(consent.json()["redirect_url"]).query)["code"][0]
    tok = httpx.post(f"{_auth()}/oauth/token", headers=_h(), data={
        "grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT, "client_id": client_id,
        "code_verifier": verifier})
    assert tok.status_code == 200, tok.text
    assert tok.json().get("refresh_token")  # Claude keeps the connection without asking again
    return tok.json()["access_token"]


@pytest.fixture(scope="module")
def mcp():
    import api.index as api
    client = TestClient(api.app)
    _, session = sign_up()
    token = oauth_token(session)

    def call(name: str, token_: str = token, **args):
        r = client.post("/api/mcp", headers={"Authorization": f"Bearer {token_}"},
                        json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}})
        assert r.status_code == 200, r.text
        res = r.json()["result"]
        text = res["content"][0]["text"]
        return (text if res["isError"] else json.loads(text)), res["isError"]

    def ok(name: str, **args):
        out, err = call(name, **args)
        assert not err, f"{name}: {out}"
        return out

    init = client.post("/api/mcp", headers={"Authorization": f"Bearer {token}"},
                       json={"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})
    assert init.json()["result"]["serverInfo"]["name"] == "helm"
    call.token = token
    return call, ok


def test_tasks_end_to_end(mcp):
    call, ok = mcp
    areas = ok("list_areas")
    assert areas and all("id" in a for a in areas)  # new users get the default areas
    family = next(a for a in areas if a["name"] == "Family")

    added = ok("add_task", title="Plan the Christmas trip", area_id=family["id"], est_min=45)["added"]
    assert added["area_id"] == family["id"]
    assert any(t["id"] == added["id"] for t in ok("get_inbox"))
    found = ok("search", query="christmas")
    assert [t["title"] for t in found["tasks"]] == ["Plan the Christmas trip"] and found["tasks"][0]["area"] == "Family"

    ok("update_task", id=added["id"], notes="Ask about dates first")
    ok("schedule_task", id=added["id"], date="2026-12-09", time="14:30")
    day = ok("get_day", date="2026-12-09")
    assert [t["title"] for t in day["tasks"]] == ["Plan the Christmas trip"] and day["tasks"][0]["due_time"].startswith("14:30")
    week = ok("get_week", start="2026-12-09")
    assert week["week_of"] == "2026-12-07" and week["days"][2]["planned_min"] == 45
    assert not any(t["id"] == added["id"] for t in ok("get_inbox"))

    ok("schedule_task", id=added["id"], when="this_week")
    ok("complete_task", id=added["id"])
    done = ok("get_completions")
    assert any(c["title"] == "Plan the Christmas trip" for c in done["completed"])
    assert "already done" in call("complete_task", id=added["id"])[0]

    ok("delete_task", id=added["id"])
    assert ok("search", query="christmas", include_done=True)["tasks"] == []


def test_projects_goals_and_actions(mcp):
    _, ok = mcp
    work = next(a for a in ok("list_areas") if a["name"].startswith("Field"))
    project = ok("create_project", title="Launch the podcast", area_id=work["id"], goal="Publish 4 episodes",
                 why="Share what we learn", finish_date="2027-03-31")["created"]
    action = ok("add_task", title="Book the studio", project_id=project["id"])["added"]
    assert action["area_id"] == work["id"]  # takes the project's area
    assert not any(t["id"] == action["id"] for t in ok("get_inbox"))  # undated project actions stay on the project
    detail = ok("get_project", id=project["id"])
    assert detail["goal"]["goal"] == "Publish 4 episodes" and detail["why"] == "Share what we learn"
    assert [a["title"] for a in detail["open_actions"]] == ["Book the studio"]
    assert any(g["goal"] == "Publish 4 episodes" for g in ok("list_goals", area_id=work["id"]))
    assert any(p["id"] == project["id"] for p in ok("list_projects", area_id=work["id"]))

    ok("delete_project", id=project["id"])
    task = ok("search", query="Book the studio")["tasks"][0]
    assert "project_id" not in task  # the action stays, without a project
    assert any(t["id"] == task["id"] for t in ok("get_inbox"))  # and, undated, comes back to the Inbox
    assert not any(g["goal"] == "Publish 4 episodes" for g in ok("list_goals"))  # the goal went with it


def test_notes_and_plaud_dedupe(mcp):
    call, ok = mcp
    note = ok("create_note", title="Call with Dan", body="# Summary\n\nPricing is fine\n\n- send deck",
              kind="recording", source="Plaud", external_id="plaud-123")["created"]
    again = ok("create_note", title="Call with Dan (again)", body="dup", kind="recording", external_id="plaud-123")
    assert again["already_in_helm"]["id"] == note["id"]
    ok("update_note", id=note["id"], append="Follow up Friday")
    text = ok("get_note", id=note["id"])
    assert text["kind"] == "recording" and text["source"] == "Plaud"
    assert text["body"] == "Summary\nPricing is fine\n- send deck\nFollow up Friday"
    assert ok("search", query="pricing")["notes"][0]["id"] == note["id"]
    ok("delete_note", id=note["id"])
    assert "No note" in call("get_note", id=note["id"])[0]


def test_another_users_data_is_invisible(mcp):
    call, ok = mcp
    mine = ok("add_task", title="Private task for RLS check")["added"]
    _, other_session = sign_up()
    other = oauth_token(other_session)
    out, err = call("search", token_=other, query="Private task for RLS")
    assert not err and out["tasks"] == []
    out, err = call("delete_task", token_=other, id=mine["id"])
    assert err and "No task" in out
    out, err = call("update_task", token_=other, id=mine["id"], title="hijacked")
    assert err
    assert ok("search", query="Private task for RLS")["tasks"][0]["title"] == "Private task for RLS check"


def test_subtasks(mcp):
    ok = mcp[1]
    main = ok("add_task", title="Pack for the cabin", date="2030-03-04")["added"]
    sub = ok("add_task", title="Find the lantern", parent_id=main["id"])["added"]
    ok("add_task", title="Buy batteries", parent_id=main["id"], date="2030-03-02")
    day = ok("get_day", date="2030-03-04")["tasks"]
    task = next(t for t in day if t["id"] == main["id"])
    assert [s["title"] for s in task["subtasks"]] == ["Find the lantern", "Buy batteries"]
    # Its own date puts it on that day by itself; one without a date isn't an Inbox task.
    assert [t["parent_id"] for t in ok("get_day", date="2030-03-02")["tasks"]] == [main["id"]]
    assert sub["id"] not in [t["id"] for t in ok("get_inbox")]
    ok("complete_task", id=main["id"])
    assert ok("get_day", date="2030-03-02")["tasks"] == []


def test_delete_task_removes_its_files(mcp):
    call, ok = mcp
    import jwt
    token = call.token
    user_id = jwt.decode(token, options={"verify_signature": False})["sub"]
    task = ok("add_task", title="Task with a photo")["added"]
    path = f"{user_id}/{task['id']}/receipt.png"
    storage = f"{os.environ['SUPABASE_URL']}/storage/v1/object/attachments/{path}"
    up_ = httpx.post(storage, headers={**_h(token), "Content-Type": "image/png"}, content=b"\x89PNG fake")
    assert up_.is_success, up_.text
    row = httpx.post(f"{os.environ['SUPABASE_URL']}/rest/v1/item_attachments", headers=_h(token),
                     json={"item_id": task["id"], "path": path, "name": "receipt.png", "mime": "image/png", "size": 9})
    assert row.is_success, row.text
    assert httpx.get(storage, headers=_h(token)).status_code == 200
    ok("delete_task", id=task["id"])
    assert httpx.get(storage, headers=_h(token)).status_code in (400, 404)  # the file is gone from storage
