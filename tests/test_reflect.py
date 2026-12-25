"""Devotional and Personal development conversations: Helm's next line and the write-up."""

from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient

import api.index as api
import api.reflect as reflect
from api.reflect import ReflectTurn, parse_answers, parse_turn, to_messages

client = TestClient(api.app)
BOOK = "11111111-1111-4111-8111-111111111111"
BODY = {
    "notebook_id": BOOK,
    "fields": [{"q": "What did I just read?", "a": "Psalm 119:105"}, {"q": "Prayer", "a": ""}],
    "chat": [{"role": "helm", "text": "What did you read today?"}, {"role": "me", "text": "Psalm 119:105"}],
}


def test_parse_turn():
    assert parse_turn('```json\n{"reply": " A lamp. ", "question": 2}\n```', 2) == {"reply": "A lamp.", "question": 1}
    for bad in ("0", "3", "true", '"2"', "null"):
        assert parse_turn('{"reply": "Hi", "question": %s}' % bad, 2)["question"] is None
    assert parse_turn("What stood out?", 2) == {"reply": "What stood out?", "question": None}
    # Broken JSON is never shown to him as if Helm said it.
    assert parse_turn('{"reply": "cut o', 2) is None
    assert parse_turn("", 2) is None


def test_parse_answers_needs_one_string_per_question():
    assert parse_answers('{"answers": ["Read.\\n\\n\\n\\nMore", ""]}', 2) == ["Read.\n\nMore", ""]
    assert parse_answers('{"answers": ["only one"]}', 2) is None
    assert parse_answers('{"answers": ["", " "]}', 2) is None
    assert parse_answers('{"answers": [1, "b"]}', 2) is None
    assert parse_answers("Sorry, I can't.", 2) is None


def test_messages_alternate_and_start_with_the_person():
    chat = [ReflectTurn(role=r, text=t) for r, t in (("helm", "Q1"), ("me", "a"), ("me", "b"), ("helm", "Q2"), ("me", "c"))]
    msgs = to_messages(chat)
    assert [m["role"] for m in msgs] == ["user", "assistant", "user", "assistant", "user"]
    assert msgs[2]["content"] == "a\n\nb"


class Resp:
    is_success = True

    def __init__(self, data):
        self.data = data

    def json(self):
        return self.data


@pytest.fixture
def helm(monkeypatch):
    """A signed-in person whose notebook and AI answer each test sets."""
    state = {"books": [{"key": "devotional", "ai_read": True}], "raw": "", "calls": []}

    class Rest:
        def get(self, path, params=None):
            return Resp(state["books"] if path == "/notebooks" else [{"ai_model": "anthropic/claude-opus-4.5"}])

    @contextmanager
    def fake_rest(_token):
        yield Rest()

    # The same signature as the real function, so a wrong call fails here instead of in production.
    def fake_llm(system, messages, *, model=None, max_tokens=1536, timeout=45):
        state["calls"].append({"system": system, "messages": messages, "model": model})
        return state["raw"], model

    api.app.dependency_overrides[api.ai_token] = lambda: "tok"
    monkeypatch.setattr(api, "rest", fake_rest)
    monkeypatch.setattr(api, "user_guidance", lambda _c: "About the person: husband, dad.")
    monkeypatch.setattr(reflect, "call_llm_messages", fake_llm)
    yield state
    api.app.dependency_overrides.pop(api.ai_token, None)


def test_turn_replies_with_his_context_and_model(helm):
    helm["raw"] = '{"reply": "One step at a time. How do you want to pray about that?", "question": 2}'
    r = client.post("/api/reflect/turn", json=BODY)
    assert r.status_code == 200 and r.json() == {"reply": "One step at a time. How do you want to pray about that?", "question": 1}
    call = helm["calls"][0]
    assert "1. What did I just read? (covered)" in call["system"] and "2. Prayer (not yet)" in call["system"]
    assert "husband, dad" in call["system"] and call["model"] == "anthropic/claude-opus-4.5"


def test_write_returns_answers_or_an_error_the_app_falls_back_from(helm):
    helm["raw"] = '{"answers": ["I read Psalm 119:105.", ""]}'
    assert client.post("/api/reflect/write", json=BODY).json() == {"answers": ["I read Psalm 119:105.", ""]}
    helm["raw"] = "I can't do that."
    assert client.post("/api/reflect/write", json=BODY).status_code == 502


@pytest.mark.parametrize("route", ["turn", "write"])
def test_private_other_and_missing_notebooks_never_reach_the_ai(helm, route):
    for books, status in (([{"key": "devotional", "ai_read": False}], 403), ([{"key": "coaching", "ai_read": True}], 404), ([], 404)):
        helm["books"] = books
        assert client.post(f"/api/reflect/{route}", json=BODY).status_code == status
    assert helm["calls"] == []


def test_very_long_conversations_are_refused(helm):
    long = {**BODY, "chat": [{"role": "me", "text": "x" * 8000}] * 8}
    assert client.post("/api/reflect/turn", json=long).status_code == 413


def test_sign_in_is_required():
    assert client.post("/api/reflect/turn", json=BODY).status_code == 401
