"""Break it down (project page): interview, parts, order and part actions. Parsers and endpoints, model mocked."""

import json

import pytest
from fastapi.testclient import TestClient

import api.index as api
from api.index import app, clean_part, current_token, parse_order, parse_part_actions, parse_parts, parse_questions, parse_sharpen

PROJECT = {
    "id": "p1", "title": "Garage workshop", "purpose": "<p>A place to build with the kids</p>", "area_id": "a1",
    "brief": [{"q": "What's in the garage now?", "a": "Old paint, bikes, boxes"}],
    "dump": "Up at 6:30 on Saturdays, two hours each time. Dad can help.", "measures": ["Saturdays worked"],
    "chunk_order": [{"name": "Clear it out", "kind": "milestone", "done_when": "floor empty"}, {"name": "Lay out the space"}, {"name": "Build the bench"}],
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
    raw = json.dumps({"parts": [{"name": "Clear it out", "kind": "milestone", "done_when": "floor empty", "then_next": "Lay out"},
                                {"name": "clear IT out"}, {"name": " ", "done_when": "x"}, "junk"]
                     + [{"name": f"Part {n}", "kind": "rhythm", "how_often": "weekly", "for_what": "x"} for n in range(10)]})
    out = parse_parts(raw)
    parts = out["parts"]
    assert parts[0] == {"name": "Clear it out", "kind": "milestone", "done_when": "floor empty", "then_next": "Lay out", "suggested": [], "asks": []}
    assert len(parts) == api.MAX_PARTS and all(p["name"] for p in parts)
    assert out["dropped"] == []


# Ryan's own bar (2026-12-16): up at 6:30, 30 minutes of reading and prayer, a routine after 14 days in a row.
def test_practice_keeps_his_numbers_and_only_valid_slots():
    p = clean_part({"name": "Morning reading and prayer", "kind": "practice", "cadence": "daily", "at": "6:30",
                    "minutes": "30", "target_days": 14, "cue": "right after I get up", "smallest": "One chapter",
                    "if_slips": "If I'm up late, then before email", "how_often": "junk for a practice",
                    "suggested": ["smallest", "if_slips", "cue"], "asks": [{"field": "minutes", "question": "How long?"}]})
    assert p == {"name": "Morning reading and prayer", "kind": "practice", "cadence": "daily", "at": "06:30", "minutes": 30,
                 "target_days": 14, "cue": "right after I get up", "smallest": "One chapter",
                 "if_slips": "If I'm up late, then before email", "suggested": ["smallest", "if_slips", "cue"], "asks": []}


def test_missing_or_guessed_numbers_become_questions_not_guesses():
    # Helm "suggested" the minutes and the 14 days: that's a guess, so they're dropped and asked instead.
    p = clean_part({"name": "Morning reading", "kind": "practice", "minutes": 30, "target_days": 14,
                    "suggested": ["minutes", "target_days"], "asks": [{"field": "at", "question": "What time?", "options": ["6:30", "7:00"]}]})
    assert "minutes" not in p and "target_days" not in p and p["suggested"] == []
    assert [a["field"] for a in p["asks"]] == ["when", "minutes", "target_days"]
    assert p["asks"][0] == {"field": "when", "question": "What time?", "options": ["6:30", "7:00"]}
    m = clean_part({"name": "Finish Acts", "kind": "milestone", "how_much": "28 chapters, 1 a day", "done_when": "Acts 28 read"})
    assert m["asks"] == [{"field": "then_next", "question": api.REQUIRED["milestone"]["then_next"], "options": []}]
    r = clean_part({"name": "Meet with Chad", "kind": "rhythm", "first_move": "Text Chad to set a time", "suggested": ["first_move"]})
    assert [a["field"] for a in r["asks"]] == ["how_often", "for_what"] and r["first_move"] == "Text Chad to set a time"


def test_open_part_asks_and_bad_values_are_dropped():
    o = clean_part({"name": "Joyful practices", "kind": "open", "minutes": 20})
    assert o == {"name": "Joyful practices", "kind": "open", "suggested": [],
                 "asks": [{"field": "meaning", "question": api.OPEN_QUESTION, "options": []}]}
    assert clean_part({"name": "x", "kind": "weird"})["kind"] == "open"
    bad = clean_part({"name": "Run", "kind": "practice", "cadence": "days", "days": [9], "at": "25:00", "minutes": 0,
                      "target_days": True, "cue": "after coffee"})
    assert "cadence" not in bad and "at" not in bad and "minutes" not in bad and "target_days" not in bad
    assert [a["field"] for a in bad["asks"]] == ["minutes", "target_days"]  # the cue answers "when"
    wk = clean_part({"name": "Lift", "kind": "practice", "cadence": "weekly", "times_per_week": 3, "minutes": 45, "target_days": 4})
    assert wk["cadence"] == "weekly" and wk["times_per_week"] == 3 and wk["asks"] == []


def test_dropped_lines_and_sharpen():
    out = parse_parts(json.dumps({"parts": [{"name": "A", "kind": "open"}], "dropped": [{"name": "Track spiritual growth", "why": "Streaks measure it"}, {"why": "no name"}]}))
    assert out["dropped"] == [{"name": "Track spiritual growth", "why": "Streaks measure it"}]
    s = parse_sharpen(json.dumps({"result": "14 days in a row of 6:30 reading", "measures": ["Days in a row", "Days in a row", "", "a", "b", "c"], "asks": ["By when?"]}))
    assert s == {"result": "14 days in a row of 6:30 reading", "measures": ["Days in a row", "a", "b", "c"], "asks": ["By when?"]}
    assert parse_sharpen(json.dumps({"result": " "})) is None and parse_sharpen("nope") is None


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
    assert "- Clear it out (milestone; done when: floor empty)" in seen["user"]
    assert "What he said about it, in his words:\nUp at 6:30 on Saturdays" in seen["user"]
    assert "Lead measures he keeps:\n- Saturdays worked" in seen["user"]


def test_parts_use_the_answers_sent(client, monkeypatch):
    seen = llm(monkeypatch, {"parts": [{"name": "Get rid of the hazards", "kind": "milestone", "done_when": "paint gone",
                                        "then_next": "Lay out", "why": "You named old paint"}], "dropped": []})
    res = client.post("/api/ai/project/parts", json={"project_id": "p1", "answers": [{"q": "Budget?", "a": "$500"}]})
    assert res.json() == {"parts": [{"name": "Get rid of the hazards", "kind": "milestone", "why": "You named old paint",
                                     "done_when": "paint gone", "then_next": "Lay out", "suggested": [], "asks": []}], "dropped": []}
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


def test_sharpen_and_refine(client, monkeypatch):
    seen = llm(monkeypatch, {"result": "Saturdays 6:30-8:30 in the garage until the bench is built", "measures": ["Saturdays worked"], "asks": ["By when?"]})
    res = client.post("/api/ai/project/sharpen", json={"project_id": "p1"})
    assert res.json()["measures"] == ["Saturdays worked"] and "Up at 6:30" in seen["user"]
    seen = llm(monkeypatch, {"parts": [{"name": "Worship in the car", "kind": "practice", "cue": "when I start the car",
                                        "minutes": 15, "target_days": 10}, {"name": "Still vague", "kind": "open"}]})
    res = client.post("/api/ai/project/part", json={"project_id": "p1", "name": "Joyful practices", "answer": "Worship music on the drive"})
    assert [p["name"] for p in res.json()["parts"]] == ["Worship in the car"]  # an open part is never the answer
    assert seen["user"].endswith("The vague part: Joyful practices\nWhat he says it means: Worship music on the drive")
    llm(monkeypatch, {"parts": [{"name": "Still vague", "kind": "open"}]})
    assert client.post("/api/ai/project/part", json={"project_id": "p1", "name": "J", "answer": "x"}).status_code == 502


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
    for path, body in [("interview", {}), ("sharpen", {}), ("parts", {}), ("actions", {"part": "Clear it out"})]:
        res = client.post(f"/api/ai/project/{path}", json={"project_id": "p1", **body})
        assert res.status_code == 502, path
