from fastapi.testclient import TestClient

import api.index as api
from api.index import app, current_token, parse_similar

IDS = ["a", "b", "c", "d", "e"]


def test_parse_keeps_valid_groups_and_strips_fences():
    raw = (
        '```json\n{"groups": [{"kind": "merge", "ids": ["a", "b"], "title": "Use Caliber for gym and check nutrition", '
        '"reason": "same app"}, {"kind": "chunk", "ids": ["c", "d"], "title": "Gym plan", "reason": "gym steps"}]}\n```'
    )
    groups = parse_similar(raw, IDS)
    assert [g["kind"] for g in groups] == ["merge", "chunk"]
    assert groups[0]["ids"] == ["a", "b"] and groups[1]["title"] == "Gym plan"


def test_parse_drops_unknown_ids_reused_ids_singletons_and_garbage():
    raw = (
        '{"groups": ['
        '{"kind": "merge", "ids": ["a", "zzz"], "title": "x"},'  # one known id left: dropped
        '{"kind": "chunk", "ids": ["b", "c", "c"], "title": "Gym"},'  # duplicate id counted once
        '{"kind": "merge", "ids": ["c", "d"], "title": "y"},'  # c already used: only d left, dropped
        '{"kind": "split", "ids": ["d", "e"], "title": "z"},'  # unknown kind
        '{"kind": "chunk", "ids": ["d", "e"], "title": "  "}'  # no title
        "]}"
    )
    assert parse_similar(raw, IDS) == [{"kind": "chunk", "ids": ["b", "c"], "title": "Gym", "reason": ""}]
    assert parse_similar("not json", IDS) == []
    assert parse_similar('["a"]', IDS) == []


def test_endpoint_sends_titles_and_chunks_and_returns_groups(monkeypatch):
    seen = {}

    def fake_llm(task, system, user_content, **kw):
        seen.update(task=task, user=user_content)
        return '{"groups": [{"kind": "merge", "ids": ["1", "2"], "title": "Merged"}]}'

    monkeypatch.setattr(api, "_call_llm", fake_llm)
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        res = TestClient(app).post("/api/ai/similar", json={
            "items": [{"id": "1", "title": "Use Caliber"}, {"id": "2", "title": "Caliber for gym", "chunk": "Gym plan"}],
            "chunks": ["Gym plan", "Gym plan"],
        })
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 200
    assert res.json()["groups"][0]["ids"] == ["1", "2"]
    assert seen["task"] == "similar"
    assert "Existing chunk labels: Gym plan" in seen["user"] and "[chunk: Gym plan]" in seen["user"]


def test_endpoint_skips_the_call_for_fewer_than_two_tasks(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("called")))
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        res = TestClient(app).post("/api/ai/similar", json={"items": [{"id": "1", "title": "Only one"}]})
    finally:
        app.dependency_overrides.clear()
    assert res.json() == {"groups": []}
