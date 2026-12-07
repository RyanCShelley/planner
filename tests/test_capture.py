"""Watch / Shortcut capture: token checks, cleanup, fallback, and what the watch is told."""

import json

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import api.index as api

USER = "00000000-0000-0000-0000-0000000000a0"


class Resp:
    def __init__(self, data, status=200):
        self._data, self.status_code = data, status
        self.is_success = status < 400
        self.text = json.dumps(data)

    def json(self):
        return self._data

    def raise_for_status(self):
        if not self.is_success:
            raise RuntimeError(self.status_code)


class FakeDB:
    """Stands in for service_rest(): records inserts, answers the token RPC and guidance reads."""

    def __init__(self, rpc_rows=None):
        self.inserted, self.rpc_rows, self.rpc_calls = [], rpc_rows or [], []

    def __call__(self, *_a, **_k):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        assert path == "/helm_context" and params["user_id"] == f"eq.{USER}"  # only this user's instructions
        return Resp([{"kind": "instructions", "title": "", "body": "Keep titles short.", "enabled": True}])

    def post(self, path, json=None, params=None):
        if path == "/rpc/capture_token_use":
            self.rpc_calls.append(json)
            return Resp(self.rpc_rows)
        assert path == "/items"
        self.inserted.extend(json)
        return Resp([{"id": str(i)} for i, _ in enumerate(json)], 201)


@pytest.fixture
def db(monkeypatch):
    fake = FakeDB()
    monkeypatch.setattr(api, "service_rest", fake)
    api.app.dependency_overrides[api.capture_user] = lambda: USER
    yield fake
    api.app.dependency_overrides.clear()


def test_dictation_is_cleaned_into_inbox_items(db, monkeypatch):
    seen = {}

    def llm(task, system, user_content, **_k):
        seen.update(task=task, system=system, text=user_content)
        return '{"lines": ["Call the plumber", "Buy milk"]}'

    monkeypatch.setattr(api, "_call_llm", llm)
    r = TestClient(api.app).post("/api/capture", json={"text": "um call the plumber and uh buy milk", "source": "Apple Watch"})
    assert r.status_code == 200
    body = r.json()
    assert body["lines"] == ["Call the plumber", "Buy milk"] and body["cleaned"] is True
    assert body["message"] == "Added to Helm\n• Call the plumber\n• Buy milk"
    assert seen["task"] == "cleanup" and "Keep titles short." in seen["system"]
    assert [row["title"] for row in db.inserted] == ["Call the plumber", "Buy milk"]
    for row in db.inserted:
        # Written as the token's owner, tagged with the device, the original kept beside the rewrite.
        assert row["user_id"] == USER and row["source"] == "Apple Watch"
        assert row["notes"] == "Dictated: um call the plumber and uh buy milk"
        # Lands in the Inbox: no date, no slot.
        assert "due_date" not in row and "block_id" not in row


def test_unchanged_single_line_has_no_notes(db, monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: '{"lines": ["Buy milk"]}')
    r = TestClient(api.app).post("/api/capture", json={"text": "Buy milk"})
    assert r.json()["message"] == "Added to Helm: Buy milk"
    assert db.inserted == [{"user_id": USER, "title": "Buy milk", "notes": None, "source": None}]


def test_cleanup_failure_still_saves_what_was_said(db, monkeypatch):
    def boom(*a, **k):
        raise HTTPException(502, "gateway down")

    monkeypatch.setattr(api, "_call_llm", boom)
    r = TestClient(api.app).post("/api/capture", json={"text": "call mom about sunday"})
    assert r.status_code == 200
    assert r.json()["cleaned"] is False
    assert r.json()["message"] == "Added to Helm (not tidied up): call mom about sunday"
    assert [row["title"] for row in db.inserted] == ["call mom about sunday"]


def test_raw_skips_the_model(db, monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: pytest.fail("raw capture called the model"))
    r = TestClient(api.app).post("/api/capture", json={"text": "exactly this", "raw": True})
    assert r.status_code == 200 and db.inserted[0]["title"] == "exactly this"


def test_empty_and_oversized_text_are_refused_with_a_message(db):
    client = TestClient(api.app)
    r = client.post("/api/capture", json={"text": "   "})
    assert r.status_code == 400 and r.json()["message"].startswith("Not added to Helm:")
    r = client.post("/api/capture", json={"text": "x" * (api.MAX_TEXT + 1)})
    assert r.status_code == 422 and "longer than 4,000 characters" in r.json()["message"]
    assert db.inserted == []


def test_missing_token_is_401_with_a_message():
    r = TestClient(api.app).post("/api/capture", json={"text": "hi"})
    assert r.status_code == 401
    assert r.json()["message"] == "Not added to Helm: Missing capture token"


def test_other_routes_keep_the_plain_error_shape():
    r = TestClient(api.app).post("/api/ai/ask", json={"question": "x"})
    assert r.status_code == 401 and r.json() == {"detail": "Not signed in"}


def test_token_lookup_unknown_revoked_and_rate_limited(monkeypatch):
    token, hashed = api.new_capture_token()

    fake = FakeDB(rpc_rows=[])
    monkeypatch.setattr(api, "service_rest", fake)
    with pytest.raises(HTTPException) as e:
        api.capture_token_user(token)  # unknown or revoked: the function returns no row
    assert e.value.status_code == 401
    assert fake.rpc_calls == [{"p_hash": hashed, "p_max_per_hour": api.CAPTURES_PER_HOUR}]  # only the hash leaves

    monkeypatch.setattr(api, "service_rest", FakeDB(rpc_rows=[{"user_id": USER, "allowed": False}]))
    with pytest.raises(HTTPException) as e:
        api.capture_token_user(token)
    assert e.value.status_code == 429

    monkeypatch.setattr(api, "service_rest", FakeDB(rpc_rows=[{"user_id": USER, "allowed": True}]))
    assert api.capture_token_user(token) == USER


def test_token_is_made_with_the_users_session_and_shown_once(monkeypatch):
    sent = {}

    class UserDB(FakeDB):
        def post(self, path, json=None, params=None):
            sent.update(path=path, json=json, params=params)
            return Resp([{"id": "t1", "label": json["label"], "created_at": "2026-12-07T00:00:00Z"}], 201)

    monkeypatch.setattr(api, "rest", lambda token: UserDB())
    api.app.dependency_overrides[api.current_token] = lambda: "user-jwt"
    try:
        r = TestClient(api.app).post("/api/capture/tokens", json={"label": "Watch"})
    finally:
        api.app.dependency_overrides.clear()
    body = r.json()
    assert r.status_code == 200 and body["label"] == "Watch" and body["token"].startswith(api.CAPTURE_TOKEN_PREFIX)
    assert sent["path"] == "/capture_tokens" and sent["json"]["token_hash"] == api.hash_capture_token(body["token"])
    assert body["token"] not in json.dumps(sent)  # the database never sees the token itself
    assert "token_hash" not in sent["params"]["select"]
