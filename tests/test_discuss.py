"""Tests for Part 7A (G2) Discuss saved topic threads."""

from contextlib import contextmanager
from fastapi.testclient import TestClient

import api.discuss as discuss_mod
import api.index as api

client = TestClient(api.app)

TOPIC_ID = "11111111-1111-4111-8111-111111111111"
PROJECT_ID = "22222222-2222-4222-8222-222222222222"


class FakeResp:
    def __init__(self, data, status_code=200):
        self._data = data
        self.status_code = status_code
        self.is_success = 200 <= status_code < 300
        self.content = b"1" if data is not None else b""

    def json(self):
        return self._data


class FakeRest:
    def __init__(self):
        self.topics = [
            {
                "id": TOPIC_ID,
                "title": "Code review & ideas",
                "summary": "Initial thoughts",
                "project_id": PROJECT_ID,
                "area_id": None,
                "companion": "navigator",
                "pinned": False,
                "created_at": "2026-12-22T10:00:00Z",
                "updated_at": "2026-12-22T10:00:00Z",
            }
        ]
        self.messages = []

    def get(self, path, params=None):
        if path == "/discuss_topics":
            if params and params.get("id"):
                tid = params["id"].replace("eq.", "")
                return FakeResp([t for t in self.topics if t["id"] == tid])
            return FakeResp(self.topics)
        if path == "/discuss_messages":
            return FakeResp(self.messages)
        if path == "/projects":
            return FakeResp([{"title": "Code review & ideas", "status": "active", "finish_date": "2027-01-08"}])
        if path == "/goals":
            return FakeResp([{"goal": "Keep Helm easy to maintain"}])
        if path == "/items":
            return FakeResp([{"title": "Map modules", "chunk": "Understand", "maybe": False, "due_date": None}])
        if path == "/user_settings":
            return FakeResp([{"ai_model": None}])
        return FakeResp([])

    def post(self, path, params=None, json=None):
        if path == "/discuss_topics":
            row = {
                "id": "33333333-3333-4333-8333-333333333333",
                "title": json["title"],
                "summary": "",
                "project_id": json.get("project_id"),
                "area_id": json.get("area_id"),
                "companion": json.get("companion", "navigator"),
                "pinned": json.get("pinned", False),
                "created_at": "2026-12-22T12:00:00Z",
                "updated_at": "2026-12-22T12:00:00Z",
            }
            self.topics.insert(0, row)
            return FakeResp([row], 201)
        if path == "/discuss_messages":
            msg = {
                "id": f"m-{len(self.messages) + 1}",
                "topic_id": json["topic_id"],
                "role": json["role"],
                "body": json["body"],
                "created_at": "2026-12-22T12:01:00Z",
            }
            self.messages.append(msg)
            return FakeResp([msg], 201)
        return FakeResp([], 400)

    def patch(self, path, params=None, json=None):
        if path == "/discuss_topics":
            tid = (params or {}).get("id", "").replace("eq.", "")
            for t in self.topics:
                if t["id"] == tid:
                    t.update(json)
                    return FakeResp([t])
            return FakeResp([], 404)
        return FakeResp([])

    def delete(self, path, params=None):
        if path == "/discuss_topics":
            tid = (params or {}).get("id", "").replace("eq.", "")
            self.topics = [t for t in self.topics if t["id"] != tid]
            return FakeResp([])
        return FakeResp([])


def test_discuss_topic_lifecycle_and_messages(monkeypatch):
    fake = FakeRest()

    @contextmanager
    def fake_rest(_token):
        yield fake

    api.app.dependency_overrides[api.current_token] = lambda: "tok"
    api.app.dependency_overrides[api.ai_token] = lambda: "tok"
    monkeypatch.setattr(api, "rest", fake_rest)
    monkeypatch.setattr(api, "user_guidance", lambda _c: "Keep replies concise.")
    monkeypatch.setattr(discuss_mod, "call_llm_messages", lambda *a, **kw: "I grouped the ideas into 3 batches.")

    try:
        # List topics
        r = client.get("/api/discuss/topics")
        assert r.status_code == 200
        assert len(r.json()["topics"]) == 1

        # Create topic with Pilot companion + pin update
        r = client.post("/api/discuss/topics", json={"title": "Life Plan", "project_id": PROJECT_ID, "companion": "pilot"})
        assert r.status_code == 200
        assert r.json()["topic"]["title"] == "Life Plan"
        assert r.json()["topic"]["companion"] == "pilot"

        # Patch companion + pinned on existing topic
        pr = client.patch(f"/api/discuss/topics/{TOPIC_ID}", json={"companion": "pilot", "pinned": True})
        assert pr.status_code == 200
        assert pr.json()["topic"]["companion"] == "pilot"
        assert pr.json()["topic"]["pinned"] is True

        # Send message to topic -> saves both user and assistant messages and updates summary
        r = client.post(f"/api/discuss/topics/{TOPIC_ID}/messages", json={"body": "Group these ideas."})
        assert r.status_code == 200
        data = r.json()
        assert data["user_message"]["role"] == "user"
        assert data["assistant_message"]["body"] == "I grouped the ideas into 3 batches."
        assert data["topic"]["summary"] == "I grouped the ideas into 3 batches."

        # Read topic back with history
        r = client.get(f"/api/discuss/topics/{TOPIC_ID}")
        assert r.status_code == 200
        assert len(r.json()["messages"]) == 2

        # Delete topic
        r = client.delete(f"/api/discuss/topics/{TOPIC_ID}")
        assert r.status_code == 200
        assert r.json()["deleted"] == TOPIC_ID
    finally:
        api.app.dependency_overrides.clear()
