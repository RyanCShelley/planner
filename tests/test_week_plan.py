"""Plan the week, Batch: Helm proposes a heading and Work/Personal for each loose item. Model mocked."""

import json

import pytest
from fastapi.testclient import TestClient

import api.index as api
from api.index import app, current_token, parse_batch

A, B, C = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333"


class Resp:
    def __init__(self, data):
        self._data, self.status_code, self.is_success = data, 200, True

    def json(self):
        return self._data


class FakeRest:
    def __init__(self):
        self.params = None

    def __call__(self, _token):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        assert path == "/items"
        self.params = params
        return Resp([{"id": A, "title": "Reply to Mark re: Caliber SOW"}, {"id": B, "title": "Renew car registration"}])


@pytest.fixture(autouse=True)
def _clear():
    yield
    app.dependency_overrides.clear()


def test_parse_keeps_only_given_ids_once_with_a_heading():
    raw = json.dumps({"items": [
        {"id": A, "heading": "Comms", "work": True},
        {"id": A, "heading": "Again", "work": False},
        {"id": B, "heading": "  ", "work": False},
        {"id": "not-mine", "heading": "Admin"},
        {"id": C, "heading": "Admin", "work": "yes"},
    ]})
    assert parse_batch(raw, {A, B, C}) == [{"id": A, "heading": "Comms", "work": True}, {"id": C, "heading": "Admin", "work": False}]
    assert parse_batch("nope", {A}) == []


def test_endpoint_reads_his_items_and_passes_his_headings(monkeypatch):
    fake = FakeRest()
    seen = {}
    monkeypatch.setattr(api, "rest", fake)
    monkeypatch.setattr(api, "user_guidance", lambda *a, **k: "")
    monkeypatch.setattr(api, "_call_llm", lambda task, system, user_content, **k: seen.update(user=user_content) or json.dumps(
        {"items": [{"id": A, "heading": "Comms", "work": True}, {"id": B, "heading": "Admin", "work": False}]}))
    app.dependency_overrides[current_token] = lambda: "t"
    res = TestClient(app).post("/api/ai/batch", json={"ids": [A, B], "headings": ["Comms", "$"]})
    assert res.status_code == 200, res.text
    assert res.json()["items"][0] == {"id": A, "heading": "Comms", "work": True}
    assert fake.params["id"] == f"in.({A},{B})"
    assert seen["user"].startswith("Headings I already use: Comms, $")
    assert "Renew car registration" in seen["user"]


def test_unusable_answer_is_502(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest())
    monkeypatch.setattr(api, "user_guidance", lambda *a, **k: "")
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: "sorry")
    app.dependency_overrides[current_token] = lambda: "t"
    assert TestClient(app).post("/api/ai/batch", json={"ids": [A]}).status_code == 502
