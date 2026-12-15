"""Life Plan deck: Helm drafts cards from his documents and a line per value. Parser and endpoint, model mocked."""

import json

import pytest
from fastapi.testclient import TestClient

import api.index as api
from api.index import app, current_token, parse_deck

VALUES = ["Faithfulness", "Kindness", "Mercy", "Truthfulness", "Discipline", "Joy"]


class Resp:
    def __init__(self, data):
        self._data, self.status_code, self.is_success = data, 200, True

    def json(self):
        return self._data


class FakeRest:
    def __init__(self, docs):
        self.docs = docs

    def __call__(self, _token):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        if path == "/life_plan_docs":
            return Resp(self.docs)
        if path == "/life_values":
            return Resp([{"name": n} for n in VALUES])
        raise AssertionError(path)


DOCS = [
    {"slug": "resolutions", "title": "Mission & Resolutions", "body": "<p>Chief aim: build a life that points people to Christ.</p><p>Resolved: lead my family first.</p>"},
    {"slug": "think_and_grow_rich", "title": "Financial Focus", "body": ""},
]


def client(monkeypatch, docs=DOCS):
    monkeypatch.setattr(api, "rest", FakeRest(docs))
    app.dependency_overrides[current_token] = lambda: "t"
    return TestClient(app)


@pytest.fixture(autouse=True)
def _clear():
    yield
    app.dependency_overrides.clear()


def test_parse_keeps_known_kinds_dedupes_and_matches_values():
    raw = json.dumps({"cards": [
        {"kind": "mission", "title": "Chief aim", "body": "Build a life that points people to Christ."},
        {"kind": "resolution", "title": "Family", "body": "Lead my family first."},
        {"kind": "resolution", "title": "Dup", "body": "lead my family FIRST."},
        {"kind": "quote", "title": "x", "body": "not a kind"},
        {"kind": "financial", "title": "", "body": "  "},
        "junk",
    ], "values": [
        {"name": "discipline", "looks_like": "Hard thing first."},
        {"name": "Patience", "looks_like": "not one of his"},
        {"name": "Joy", "looks_like": ""},
    ]})
    deck = parse_deck(raw, VALUES)
    assert [c["kind"] for c in deck["cards"]] == ["mission", "resolution"]
    assert deck["values"] == [{"name": "Discipline", "looks_like": "Hard thing first."}]
    assert parse_deck("not json", VALUES) == {"cards": [], "values": []}


def test_endpoint_sends_only_written_docs_and_the_values(monkeypatch):
    seen = {}

    def fake(task, system, user_content, **kw):
        seen.update(task=task, user=user_content)
        return json.dumps({"cards": [{"kind": "mission", "title": "Aim", "body": "Point people to Christ."}], "values": []})

    monkeypatch.setattr(api, "_call_llm", fake)
    res = client(monkeypatch).post("/api/ai/deck/draft")
    assert res.status_code == 200 and res.json()["cards"][0]["body"] == "Point people to Christ."
    assert "## Mission & Resolutions" in seen["user"] and "Financial Focus" not in seen["user"]
    assert seen["user"].endswith("Values: " + ", ".join(VALUES))


def test_no_documents_is_400_without_a_model_call(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("called")))
    res = client(monkeypatch, docs=[{"slug": "resolutions", "title": "M", "body": "<p></p>"}]).post("/api/ai/deck/draft")
    assert res.status_code == 400


def test_unusable_answer_is_502(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: "sorry")
    assert client(monkeypatch).post("/api/ai/deck/draft").status_code == 502
