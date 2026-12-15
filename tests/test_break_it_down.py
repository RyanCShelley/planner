"""Break it down (project page): interview, parts, order and part actions. Parsers and endpoints, model mocked."""

import json

import pytest
from fastapi.testclient import TestClient

import api.index as api
from api.index import app, current_token, parse_order, parse_part_actions, parse_parts, parse_questions

PROJECT = {
    "id": "p1", "title": "Garage workshop", "purpose": "<p>A place to build with the kids</p>", "area_id": "a1",
    "brief": [{"q": "What's in the garage now?", "a": "Old paint, bikes, boxes"}],
    "chunk_order": [{"name": "Clear it out", "done_when": "floor empty"}, {"name": "Lay out the space"}, {"name": "Build the bench"}],
}


class Resp:
    def __init__(self, data):
        self._data, self.status_code, self.is_success = data, 200, True

    def json(self):
        return self._data


class FakeRest:
    def __init__(self, project):
        self.project = project

    def __call__(self, _token):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        if path == "/projects":
            assert params["id"] == "eq.p1"
            return Resp([self.project] if self.project else [])
        if path == "/goals":
            return Resp([{"goal": "Garage works as a workshop: bench, tools on the wall, room for one car"}])
        if path == "/areas":
            return Resp([{"name": "Field & Function"}])
        if path == "/items":
            return Resp([{"title": "Pull everything onto the driveway", "chunk": "Clear it out", "done_at": "2026-12-15"}])
        if path == "/helm_context":
            return Resp([])
        raise AssertionError(path)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest(dict(PROJECT)))
    app.dependency_overrides[current_token] = lambda: "t"
    yield TestClient(app)
    app.dependency_overrides.clear()


def llm(monkeypatch, answer):
    seen = {}

    def fake(task, system, user_content, **kw):
        seen.update(task=task, system=system, user=user_content)
        return answer if isinstance(answer, str) else json.dumps(answer)

    monkeypatch.setattr(api, "_call_llm", fake)
    return seen


# --- parsers ---------------------------------------------------------------------------------------------------

def test_questions_capped_at_three_and_cleaned():
    raw = '```json\n{"questions": ["What exists?", "  What is in the way?\\n", "", 4, "Budget?", "Who helps?"]}\n```'
    assert parse_questions(raw) == ["What exists?", "What is in the way?", "Budget?"]
    assert parse_questions("nope") == []


def test_parts_dedupe_trim_and_cap():
    raw = json.dumps({"parts": [{"name": "Clear it out", "done_when": "floor empty"}, {"name": "clear IT out"},
                                {"name": " ", "done_when": "x"}, "junk"] + [{"name": f"Part {n}"} for n in range(10)]})
    parts = parse_parts(raw)
    assert parts[0] == {"name": "Clear it out", "done_when": "floor empty", "why": ""}
    assert len(parts) == api.MAX_PARTS and all(p["name"] for p in parts)


def test_order_needs_every_part_once_and_waits_only_on_earlier_parts():
    names = ["Clear it out", "Lay out the space", "Build the bench"]
    raw = json.dumps({"note": "Clear first.", "parts": [
        {"name": "clear it out", "why": "Everything needs the floor", "waits_on": ["Build the bench"]},
        {"name": "Lay out the space", "why": "Measure empty", "waits_on": ["Clear it out", "Nope"]},
        {"name": "Build the bench", "why": "Last", "waits_on": ["Lay out the space", "Lay out the space", "Build the bench"]},
    ]})
    plan = parse_order(raw, names)
    assert plan["note"] == "Clear first."
    assert [p["name"] for p in plan["parts"]] == names
    assert plan["parts"][0]["waits_on"] == []  # can't wait on a later part
    assert plan["parts"][1]["waits_on"] == ["Clear it out"]
    assert plan["parts"][2]["waits_on"] == ["Lay out the space"]  # deduped, never itself


def test_order_missing_or_unknown_part_is_rejected():
    names = ["A", "B"]
    assert parse_order(json.dumps({"parts": [{"name": "A"}]}), names) is None
    assert parse_order(json.dumps({"parts": [{"name": "A"}, {"name": "C"}]}), names) is None
    assert parse_order(json.dumps({"parts": [{"name": "A"}, {"name": "A"}, {"name": "B"}]}), names)["parts"][1]["name"] == "B"
    assert parse_order("garbage", names) is None


def test_part_actions_skip_existing_and_odd_estimates():
    raw = json.dumps({"actions": [{"title": "Pull everything onto the driveway"}, {"title": "Sort into donate / dump / store", "est_min": 120},
                                  {"title": "Shelve the keep boxes", "est_min": 37}, {"title": "sort into donate / dump / store"}]})
    acts = parse_part_actions(raw, {"pull everything onto the driveway"})
    assert acts == [{"title": "Sort into donate / dump / store", "est_min": 120}, {"title": "Shelve the keep boxes", "est_min": None}]


# --- endpoints -------------------------------------------------------------------------------------------------

def test_interview_sends_the_project_without_old_answers(client, monkeypatch):
    seen = llm(monkeypatch, {"questions": ["What has to go?", "Budget?"]})
    res = client.post("/api/ai/project/interview", json={"project_id": "p1"})
    assert res.status_code == 200 and res.json() == {"questions": ["What has to go?", "Budget?"]}
    assert seen["task"] == "chunk"
    assert "Result (definition of done): Garage works as a workshop" in seen["user"]
    assert "Why it matters: A place to build with the kids" in seen["user"]
    assert "Old paint" not in seen["user"]  # asks fresh, not from last time's answers
    assert "Clear it out (done when: floor empty)" in seen["user"]


def test_parts_use_the_answers_sent(client, monkeypatch):
    seen = llm(monkeypatch, {"parts": [{"name": "Get rid of the hazards", "done_when": "paint gone", "why": "You named old paint"}]})
    res = client.post("/api/ai/project/parts", json={"project_id": "p1", "answers": [{"q": "Budget?", "a": "$500"}]})
    assert res.json() == {"parts": [{"name": "Get rid of the hazards", "done_when": "paint gone", "why": "You named old paint"}]}
    assert "Q: Budget?\nA: $500" in seen["user"] and "Old paint" not in seen["user"]
    assert "[part: Clear it out] (done)" in seen["user"]


def test_order_returns_a_full_plan_or_502(client, monkeypatch):
    llm(monkeypatch, {"note": "n", "parts": [{"name": n} for n in ["Lay out the space", "Clear it out", "Build the bench"]]})
    res = client.post("/api/ai/project/order", json={"project_id": "p1"})
    assert [p["name"] for p in res.json()["parts"]] == ["Lay out the space", "Clear it out", "Build the bench"]
    llm(monkeypatch, {"parts": [{"name": "Clear it out"}]})
    res = client.post("/api/ai/project/order", json={"project_id": "p1"})
    assert res.status_code == 502 and "order" in res.json()["detail"]


def test_order_with_one_part_skips_the_model(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest({**PROJECT, "chunk_order": [{"name": "Only"}]}))
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("called")))
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        res = TestClient(app).post("/api/ai/project/order", json={"project_id": "p1"})
    finally:
        app.dependency_overrides.clear()
    assert res.json() == {"note": "", "parts": [{"name": "Only", "why": "", "waits_on": []}]}


def test_actions_for_one_part(client, monkeypatch):
    seen = llm(monkeypatch, {"actions": [{"title": "Sort into donate / dump / store", "est_min": 120}]})
    res = client.post("/api/ai/project/actions", json={"project_id": "p1", "part": "Clear it out"})
    assert res.json() == {"actions": [{"title": "Sort into donate / dump / store", "est_min": 120}]}
    assert seen["user"].endswith("Suggest actions for this part: Clear it out")


def test_unknown_project_is_404(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest(None))
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        res = TestClient(app).post("/api/ai/project/interview", json={"project_id": "p1"})
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 404


def test_unusable_answers_are_502(client, monkeypatch):
    llm(monkeypatch, "sorry")
    for path, body in [("interview", {}), ("parts", {}), ("actions", {"part": "Clear it out"})]:
        res = client.post(f"/api/ai/project/{path}", json={"project_id": "p1", **body})
        assert res.status_code == 502, path
