"""Helm MCP server: protocol, sign-in challenge, and the helpers its tools rely on (no database)."""

from datetime import date

import pytest
from fastapi.testclient import TestClient

import api.index as api

client = TestClient(api.app)


@pytest.fixture
def signed_in(monkeypatch):
    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1", "email": "ryan@test.local"})
    return {"Authorization": "Bearer t"}


def rpc(method, params=None, msg_id=1):
    body = {"jsonrpc": "2.0", "method": method, "params": params or {}}
    if msg_id is not None:
        body["id"] = msg_id
    return body


def test_no_token_gets_the_oauth_challenge(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://ref.supabase.co")
    r = client.post("/api/mcp", json=rpc("initialize"), headers={"host": "helm.example"})
    assert r.status_code == 401
    assert r.headers["www-authenticate"] == 'Bearer resource_metadata="http://helm.example/api/oauth-protected-resource"'


def test_bad_token_gets_the_challenge_too(monkeypatch):
    def bad(token):
        raise api.HTTPException(401, "Invalid token")
    monkeypatch.setattr(api, "verify_claims", bad)
    r = client.post("/api/mcp", json=rpc("initialize"), headers={"Authorization": "Bearer nope"})
    assert r.status_code == 401 and "resource_metadata" in r.headers["www-authenticate"]


def test_uninvited_account_is_refused_not_challenged(monkeypatch):
    def uninvited(token):
        raise api.HTTPException(403, "This account isn't invited to Helm")
    monkeypatch.setattr(api, "verify_claims", uninvited)
    r = client.post("/api/mcp", json=rpc("initialize"), headers={"Authorization": "Bearer x"})
    assert r.status_code == 403


def test_protected_resource_metadata_points_at_supabase_auth(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://ref.supabase.co")
    r = client.get("/api/oauth-protected-resource",
                   headers={"x-forwarded-host": "planner-nine-steel.vercel.app", "x-forwarded-proto": "https"})
    assert r.json()["resource"] == "https://planner-nine-steel.vercel.app/api/mcp"
    assert r.json()["authorization_servers"] == ["https://ref.supabase.co/auth/v1"]


def test_initialize_echoes_a_supported_version(signed_in):
    r = client.post("/api/mcp", json=rpc("initialize", {"protocolVersion": "2025-06-18"}), headers=signed_in)
    res = r.json()["result"]
    assert res["protocolVersion"] == "2025-06-18"
    assert res["capabilities"] == {"tools": {"listChanged": False}}
    assert res["serverInfo"]["name"] == "helm"


def test_initialize_offers_the_newest_version_for_an_unknown_one(signed_in):
    r = client.post("/api/mcp", json=rpc("initialize", {"protocolVersion": "1999-01-01"}), headers=signed_in)
    assert r.json()["result"]["protocolVersion"] == api.MCP_PROTOCOL_VERSIONS[0]


def test_notification_gets_202_and_no_body(signed_in):
    r = client.post("/api/mcp", json=rpc("notifications/initialized", msg_id=None), headers=signed_in)
    assert r.status_code == 202 and r.content == b""


def test_tools_list_marks_reads_and_deletes(signed_in):
    tools = {t["name"]: t for t in client.post("/api/mcp", json=rpc("tools/list"), headers=signed_in).json()["result"]["tools"]}
    assert {
        "search", "get_day", "add_task", "complete_task", "schedule_task", "delete_task",
        "create_note", "delete_note", "create_project", "delete_project",
        "list_subtasks", "add_subtask", "get_chat", "list_discuss_topics", "get_discuss_topic",
        "get_daily_reviews", "get_weekly_reviews", "list_days_off", "add_day_off", "delete_day_off",
    } <= set(tools)
    assert tools["search"]["annotations"]["readOnlyHint"] is True
    assert tools["get_chat"]["annotations"]["readOnlyHint"] is True
    assert tools["get_daily_reviews"]["annotations"]["readOnlyHint"] is True
    assert tools["list_days_off"]["annotations"]["readOnlyHint"] is True
    assert tools["delete_task"]["annotations"]["destructiveHint"] is True
    assert tools["delete_day_off"]["annotations"]["destructiveHint"] is True
    assert tools["add_task"]["inputSchema"]["required"] == ["title"]
    assert tools["add_subtask"]["inputSchema"]["required"] == ["parent_id", "title"]
    assert tools["add_day_off"]["inputSchema"]["required"] == ["start_date"]


def test_unknown_method_and_tool(signed_in):
    assert client.post("/api/mcp", json=rpc("resources/list"), headers=signed_in).json()["error"]["code"] == -32601
    r = client.post("/api/mcp", json=rpc("tools/call", {"name": "drop_tables", "arguments": {}}), headers=signed_in)
    assert r.json()["error"]["code"] == -32602


def test_bad_arguments_come_back_as_a_tool_error(signed_in):
    r = client.post("/api/mcp", json=rpc("tools/call", {"name": "add_task", "arguments": {"title": "x", "colour": "red"}}),
                    headers=signed_in)
    res = r.json()["result"]
    assert res["isError"] and "colour" in res["content"][0]["text"]
    r = client.post("/api/mcp", json=rpc("tools/call", {"name": "get_project", "arguments": {}}), headers=signed_in)
    assert "Missing: id" in r.json()["result"]["content"][0]["text"]


def test_get_is_not_a_stream():
    assert client.get("/api/mcp").status_code == 405


def test_text_to_html_and_back():
    html = api.text_to_html("# Call notes\n\nTalked with Dan <about> pricing\nnext line\n\n- send deck\n- book follow-up")
    assert html == ("<h2>Call notes</h2><p>Talked with Dan &lt;about&gt; pricing<br>next line</p>"
                    "<ul><li><p>send deck</p></li><li><p>book follow-up</p></li></ul>")
    assert api.html_to_text(html) == "Call notes\nTalked with Dan <about> pricing\nnext line\n- send deck\n- book follow-up"


def test_search_pattern_is_quoted():
    assert api._ilike('budget, (q1) "draft"') == '"*budget, (q1)  draft*"'
    with pytest.raises(api.ToolError):
        api._ilike(' "" ')


def test_week_windows_match_helm(monkeypatch):
    monkeypatch.setattr(api, "_today", lambda: date(2026, 12, 9))  # a Wednesday
    assert api._schedule_patch({"when": "this_week"})["due_date"] == "2026-12-13"  # Helm weeks end Sunday
    assert api._schedule_patch({"when": "next_week"})["due_date"] == "2026-12-20"
    assert api._schedule_patch({"when": "this_month"}) == {"due_date": "2026-12-31", "due_time": None, "due_window": "month", "someday": False}
    assert api._schedule_patch({"when": "inbox"})["due_date"] is None
    assert api._schedule_patch({"date": "tomorrow", "time": "9:05"})["due_time"] == "09:05"
    with pytest.raises(api.ToolError):
        api._schedule_patch({"date": "next tuesday"})


def test_task_fields_are_validated():
    assert api._task_patch({"title": "  Call Dan ", "est_min": 30}) == {"title": "Call Dan", "est_min": 30}
    for bad in ({"title": " "}, {"est_min": 0}, {"repeat": "hourly"}, {"repeat_days": [7]}, {"area_id": "Family"}):
        with pytest.raises(api.ToolError):
            api._task_patch(bad)


def test_local_midnight_follows_daylight_saving():
    assert api._local_midnight("2026-12-07") == "2026-12-07T05:00:00Z"
    assert api._local_midnight("2026-07-07") == "2026-07-07T04:00:00Z"


def test_g5_mcp_handlers_chats_subtasks_reviews_days_off(monkeypatch):
    parent_id = "11111111-1111-4111-8111-111111111111"
    topic_id = "22222222-2222-4222-8222-222222222222"
    day_off_id = "33333333-3333-4333-8333-333333333333"

    class Resp:
        def __init__(self, data):
            self._d = data
            self.is_success = True
            self.status_code = 200
            self.content = b"1"
            self.headers = {"content-type": "application/json"}

        def json(self):
            return self._d

    class FakeClient:
        def get(self, path, params=None):
            if path == "/items":
                if (params or {}).get("parent_id"):
                    return Resp([{"id": "s1", "title": "Subtask A", "due_date": "2026-12-23", "done_at": None}])
                return Resp([{"id": parent_id, "title": "Main task", "due_date": "2026-12-23", "area_id": "a1"}])
            if path == "/helm_chat_messages":
                return Resp([{"id": "m1", "role": "user", "body": "What next?", "actions": [], "created_at": "2026-12-22T12:00:00Z"}])
            if path == "/helm_chat_proposals":
                return Resp([])
            if path == "/discuss_topics":
                return Resp([{"id": topic_id, "title": "Life Plan", "summary": "Stay focused", "area_id": "a1", "updated_at": "2026-12-22T12:00:00Z"}])
            if path == "/discuss_messages":
                return Resp([{"id": "dm1", "role": "assistant", "body": "Here is a plan.", "created_at": "2026-12-22T12:00:00Z"}])
            if path == "/areas":
                return Resp([{"id": "a1", "name": "Faith"}])
            if path == "/day_checkins":
                return Resp([{"day": "2026-12-22", "daily_focus": "Finish Part 7", "win_text": "Shipped Part 6"}])
            if path == "/reviews":
                return Resp([{"week_start": "2026-12-21", "summary": "Good momentum"}])
            if path == "/days_off":
                return Resp([{"id": day_off_id, "start_date": "2026-12-25", "end_date": "2026-12-26", "label": "Christmas"}])
            return Resp([])

        def request(self, method, path, params=None, json=None):
            if path == "/items" and method == "POST":
                return Resp([{"id": "s2", **json}])
            if path == "/days_off" and method == "POST":
                return Resp([{"id": day_off_id, **json}])
            return Resp([])

    c = FakeClient()
    monkeypatch.setattr(api, "_today", lambda: date(2026, 12, 22))

    subs = api.t_list_subtasks(c, {"parent_id": parent_id})
    assert subs["parent"]["title"] == "Main task" and subs["subtasks"][0]["title"] == "Subtask A"
    added_sub = api.t_add_subtask(c, {"parent_id": parent_id, "title": "Check tests", "date": "tomorrow"})
    assert added_sub["added"]["parent_id"] == parent_id and added_sub["added"]["due_date"] == "2026-12-23"

    chat = api.t_get_chat(c, {})
    assert chat["date"] == "2026-12-22" and chat["messages"][0]["body"] == "What next?"

    topics = api.t_list_discuss_topics(c, {})
    assert topics[0]["title"] == "Life Plan" and topics[0]["area"] == "Faith"
    thread = api.t_get_discuss_topic(c, {"id": topic_id})
    assert thread["messages"][0]["body"] == "Here is a plan."

    daily = api.t_get_daily_reviews(c, {})
    assert daily["days"][0]["win_text"] == "Shipped Part 6"
    weekly = api.t_get_weekly_reviews(c, {})
    assert weekly["reviews"][0]["summary"] == "Good momentum"

    off = api.t_list_days_off(c, {})
    assert off["days_off"][0]["label"] == "Christmas"
    created_off = api.t_add_day_off(c, {"start_date": "2026-12-25", "end_date": "2026-12-26", "label": "Christmas"})
    assert created_off["added"]["label"] == "Christmas"
    with pytest.raises(api.ToolError):
        api.t_add_day_off(c, {"start_date": "2026-12-26", "end_date": "2026-12-25"})
    deleted_off = api.t_delete_day_off(c, {"id": day_off_id})
    assert deleted_off["deleted"]["id"] == day_off_id
