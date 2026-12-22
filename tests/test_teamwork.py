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


# --- Plan the week: commitments (read only) and Send to Teamwork ---------------------------------

ITEM = "11111111-2222-3333-4444-555555555555"


class FakeRest:
    """rest(token) for the item, and service_rest for the key."""

    def __init__(self, items, subtasks=()):
        self.items, self.subtasks, self.deleted, self.moves, self.patched = items, list(subtasks), [], [], []

    def __call__(self, *_a):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        if path == "/work_brief_settings":
            return FakeResponse(200, [{"site": SITE, "api_key": "k", "teamwork_user_id": ME}])
        if path == "/items":
            return FakeResponse(200, self.subtasks if "parent_id" in params else self.items)
        raise AssertionError(path)

    def post(self, path, json=None):
        assert path == "/teamwork_moves"
        self.moves.append(json)
        return FakeResponse(201, None)

    def patch(self, path, params=None, json=None):
        self.patched.append((params["id"], json))
        return FakeResponse(204, None)

    def delete(self, path, params=None):
        self.deleted.append(params["id"])
        return FakeResponse(204, None)


def _auth(monkeypatch, items, subtasks=()):
    fake = FakeRest(items, subtasks)
    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1"})
    monkeypatch.setattr(api, "rest", fake)
    monkeypatch.setattr(api, "service_rest", fake)
    return fake


def test_send_makes_the_task_then_removes_it_from_helm(monkeypatch):
    fake = _auth(monkeypatch, [{"id": ITEM, "title": "Reply to Mark re: Caliber SOW", "est_min": 30, "due_date": "2026-12-22",
                                "notes": '<p>From Gmail</p><p><a href="https://mail.google.com/x">Open in Gmail</a></p>'}])
    sent = {}

    def post(url, json=None, **k):
        sent["url"], sent["body"] = url, json
        return FakeResponse(201, {"id": "9876", "STATUS": "OK"})

    monkeypatch.setattr(api.httpx, "post", post)
    monkeypatch.setattr(FakeResponse, "content", b"x", raising=False)
    r = client.post("/api/teamwork/send", json={"item_id": ITEM, "tasklist_id": "4321", "project": "Caliber", "tasklist": "SEO"},
                    headers={"Authorization": "Bearer t"})
    assert r.status_code == 200, r.text
    assert sent["url"] == f"https://{SITE}/tasklists/4321/tasks.json"
    todo = sent["body"]["todo-item"]
    assert todo["content"] == "Reply to Mark re: Caliber SOW"
    assert todo["responsible-party-id"] == str(ME)
    assert todo["due-date"] == "20261222" and todo["estimated-minutes"] == 30
    assert "Open in Gmail (https://mail.google.com/x)" in todo["description"]
    assert fake.deleted == [f"eq.{ITEM}"]
    # Helm keeps a record of the move for the wrap.
    assert fake.moves == [{"title": "Reply to Mark re: Caliber SOW", "project": "Caliber", "tasklist": "SEO",
                           "url": f"https://{SITE}/app/tasks/9876"}]
    assert r.json()["url"] == f"https://{SITE}/app/tasks/9876"


def test_send_keeps_the_task_when_teamwork_refuses(monkeypatch):
    fake = _auth(monkeypatch, [{"id": ITEM, "title": "x", "est_min": None, "due_date": None, "notes": None}])
    monkeypatch.setattr(api.httpx, "post", lambda *a, **k: FakeResponse(422, {}))
    monkeypatch.setattr(FakeResponse, "text", "", raising=False)
    r = client.post("/api/teamwork/send", json={"item_id": ITEM, "tasklist_id": "4321"}, headers={"Authorization": "Bearer t"})
    assert r.status_code == 502 and "Nothing was sent" in r.json()["detail"]
    assert fake.deleted == [] and fake.moves == []


def _sub(id_, title, **k):
    return {"id": id_, "title": title, "est_min": None, "due_date": None, "notes": None, "attachment_count": 0, **k}


def test_send_takes_the_subtasks_along_and_keeps_any_teamwork_refused(monkeypatch):
    fake = _auth(monkeypatch, [_sub(ITEM, "Launch", due_date="2026-12-22")],
                 [_sub("s1", "Write copy", due_date="2026-12-21", est_min=15), _sub("s2", "Get sign-off")])
    sent = []

    def post(url, json=None, **k):
        sent.append((url, json))
        if json.get("task", {}).get("name") == "Get sign-off":
            return FakeResponse(422, {})
        return FakeResponse(201, {"id": "9876"})

    monkeypatch.setattr(api.httpx, "post", post)
    monkeypatch.setattr(FakeResponse, "content", b"x", raising=False)
    monkeypatch.setattr(FakeResponse, "text", "", raising=False)
    r = client.post("/api/teamwork/send", json={"item_id": ITEM, "tasklist_id": "4321"}, headers={"Authorization": "Bearer t"})
    assert r.status_code == 200, r.text
    assert sent[1][0] == f"https://{SITE}/projects/api/v3/tasklists/4321/tasks.json"
    task = sent[1][1]["task"]
    assert task["name"] == "Write copy" and task["parentTaskId"] == 9876 and task["assignees"] == {"userIds": [ME]}
    assert task["dueAt"] == "2026-12-21" and task["estimatedMinutes"] == 15
    # The refused one becomes its own Helm task on the main task's day, before the main task is deleted.
    assert fake.patched == [("eq.s2", {"parent_id": None, "due_date": "2026-12-22"})]
    assert r.json()["subtasks_left"] == 1 and fake.deleted == [f"eq.{ITEM}"]


def test_send_stops_when_a_subtask_has_files(monkeypatch):
    fake = _auth(monkeypatch, [_sub(ITEM, "Launch")], [_sub("s1", "Photo", attachment_count=1)])
    monkeypatch.setattr(api.httpx, "post", lambda *a, **k: (_ for _ in ()).throw(AssertionError("sent")))
    r = client.post("/api/teamwork/send", json={"item_id": ITEM, "tasklist_id": "4321"}, headers={"Authorization": "Bearer t"})
    assert r.status_code == 409 and fake.deleted == []


def test_week_lists_my_tasks_by_project_with_overdue(monkeypatch):
    _auth(monkeypatch, [])
    included = {"projects": {"1": {"id": 1, "name": "Caliber Collision"}}, "tasklists": {"7": {"id": 7, "name": "SEO", "projectId": 1}}}
    week = {"tasks": [{"id": 5, "name": "SEO report", "dueDate": "2026-12-23T00:00:00Z", "tasklistId": 7, "estimateMinutes": 120},
                      {"id": 6, "name": "Too late", "dueDate": "2027-01-05", "tasklistId": 7}], "included": included}
    overdue = {"tasks": [{"id": 4, "name": "Sitemap", "dueDate": "2026-12-01", "tasklistId": 7}], "included": included}
    calls = []

    def get(url, params=None, **k):
        calls.append(params)
        return FakeResponse(200, overdue if params.get("taskFilter") == "overdue" else week)

    monkeypatch.setattr(api.httpx, "get", get)
    r = client.get("/api/teamwork/week?start=2026-12-21", headers={"Authorization": "Bearer t"})
    assert r.status_code == 200, r.text
    tasks = r.json()["tasks"]
    assert [t["name"] for t in tasks] == ["Sitemap", "SEO report"]
    assert tasks[0]["overdue"] and tasks[1]["est_min"] == 120 and tasks[1]["project"] == "Caliber Collision"
    assert all(p["responsiblePartyIds"] == ME for p in calls)


def test_send_needs_a_connection(monkeypatch):
    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1"})

    class Empty(FakeRest):
        def get(self, path, params=None):
            return FakeResponse(200, [])

    monkeypatch.setattr(api, "service_rest", Empty([]))
    r = client.post("/api/teamwork/send", json={"item_id": ITEM, "tasklist_id": "4321"}, headers={"Authorization": "Bearer t"})
    assert r.status_code == 409
