"""Result-first projects (project page): ideas (web search), sharpen into actions, group and order, part actions.
Parsers and endpoints, model and search mocked."""

import json

import pytest
from fastapi.testclient import TestClient

import api.index as api
from api.index import app, clean_action, current_token, parse_groups, parse_ideas, parse_part_actions, parse_sharpened

PROJECT = {
    "id": "p1", "title": "Consistent Spiritual Growth", "purpose": "<p>Joy in all I'm called to do</p>", "area_id": "a1",
    "brief": [], "dump": "", "finish_date": "2027-02-28",
    "chunk_order": [{"name": "Daily practice", "why": "Everything rides on it"}],
}
ITEMS = [
    {"id": "i1", "title": "Read Acts", "idea": True, "maybe": False, "done_at": None, "chunk": None, "spec": {}},
    {"id": "i2", "title": "Meet regularly with Chad", "idea": True, "maybe": False, "done_at": None, "chunk": None, "spec": {}},
    {"id": "i3", "title": "Text Chad to set a standing coffee", "idea": False, "maybe": False, "done_at": None,
     "chunk": "People", "idea_from": "Meet with Chad", "repeat": "never", "spec": {"kind": "rhythm", "how_often": "every other Tuesday"}},
    {"id": "i4", "title": "Read the happiness book", "idea": False, "maybe": True, "done_at": None, "chunk": None, "spec": {}},
    {"id": "i5", "title": "Set up the tracker", "idea": False, "maybe": False, "done_at": "2026-12-16", "chunk": None, "spec": {}},
]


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
            return Resp([self.project] if self.project else [])
        if path == "/goals":
            return Resp([{"goal": "I am a man whose spiritual disciplines bring joy"}])
        if path == "/areas":
            return Resp([{"name": "Faith"}])
        if path == "/items":
            return Resp(ITEMS)
        if path == "/helm_context":
            return Resp([])
        raise AssertionError(path)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest(dict(PROJECT)))
    monkeypatch.setattr(api, "_search_llm", lambda *a, **k: None)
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

def test_ideas_skip_his_own_dedupe_and_only_link_when_searched():
    raw = json.dumps({"ideas": [
        {"title": "Read Acts", "why": "dup"},
        {"title": "Tie reading to coffee", "why": "Habit stacking", "source_title": "Atomic Habits", "source_url": "https://jamesclear.com/habit-stacking"},
        {"title": "tie reading to coffee", "why": "again"},
        {"title": "Journal one line", "why": "SOAP", "source_url": "javascript:alert(1)"},
    ]})
    got = parse_ideas(raw, {"read acts"}, searched=True)
    assert got == [
        {"title": "Tie reading to coffee", "why": "Habit stacking", "source_title": "Atomic Habits", "source_url": "https://jamesclear.com/habit-stacking"},
        {"title": "Journal one line", "why": "SOAP", "source_title": None, "source_url": None},
    ]
    assert all(i["source_url"] is None for i in parse_ideas(raw, set(), searched=False))
    assert parse_ideas("Here you go: " + raw, set(), True)  # a lead-in line before the JSON is fine


def test_practice_keeps_his_numbers_and_asks_for_the_rest():
    got = clean_action({"id": "i1", "title": "Read one chapter of Acts each weekday", "kind": "practice", "repeat": "weekdays",
                        "at": "6:30", "minutes": 20, "cue": "after coffee", "smallest": "one verse", "done_when": "not for practice",
                        "suggested": ["cue", "smallest"], "suggest": "must"}, {"i1"})
    assert got == {"id": "i1", "title": "Read one chapter of Acts each weekday", "kind": "practice", "repeat": "weekdays",
                   "repeat_days": None, "at": "06:30", "minutes": 20, "suggest": "must",
                   "spec": {"kind": "practice", "cue": "after coffee", "smallest": "one verse",
                            "asks": [{"field": "target_days", "question": "How many days in a row before it counts as a routine?", "options": []}]}}


def test_guessed_numbers_are_dropped_and_asked():
    got = clean_action({"id": "i2", "title": "Read the book", "kind": "milestone", "done_when": "page 300", "minutes": 30,
                        "suggested": ["done_when", "minutes"], "asks": [{"field": "then_next", "question": "Which book next?", "options": ["Romans", "x" * 60]}],
                        "suggest": "maybe"}, {"i2"})
    assert got["minutes"] is None and "done_when" not in got["spec"] and got["suggest"] == "maybe"
    assert got["spec"]["asks"] == [
        {"field": "then_next", "question": "Which book next?", "options": ["Romans", "x" * 40]},
        {"field": "done_when", "question": "What exactly is finished when this is done?", "options": []},
    ]


def test_unknown_ids_and_bad_values_are_dropped():
    assert clean_action({"id": "zz", "title": "x"}, {"i1"}) is None
    got = clean_action({"id": "i1", "title": "Call Chad", "kind": "weird", "repeat": "daily", "at": "25:99", "minutes": 9999}, {"i1"})
    assert got["kind"] == "once" and got["repeat"] == "never" and got["at"] is None and got["minutes"] is None
    days = clean_action({"id": "i1", "title": "Run", "kind": "practice", "repeat": "days", "repeat_days": [1, 3, 9, "5"]}, {"i1"})
    assert days["repeat"] == "days" and days["repeat_days"] == [1, 3, 5]
    raw = json.dumps({"actions": [{"id": "i2", "title": "B"}, {"id": "i1", "title": "A"}, {"id": "i1", "title": "A again"}]})
    assert [a["title"] for a in parse_sharpened(raw, ["i1", "i2"])] == ["A", "B"]


def test_groups_use_each_id_once_and_collect_leftovers():
    raw = json.dumps({"note": "Habit first.", "groups": [
        {"name": "Daily practice", "why": "First", "ids": ["i1", "i9"]},
        {"name": "People", "why": "Then", "ids": ["i1", "i2"]},
        {"name": "people", "why": "dup", "ids": ["i3"]},
        {"name": "", "ids": ["i4"]},
    ]})
    assert parse_groups(raw, ["i1", "i2", "i3", "i4", "i5"]) == {"note": "Habit first.", "groups": [
        {"name": "Daily practice", "why": "First", "ids": ["i1"]},
        {"name": "People", "why": "Then", "ids": ["i2", "i3"]},
        {"name": "Other", "why": "", "ids": ["i4", "i5"]},
    ]}
    assert parse_groups("nope", ["i1"]) is None


def test_part_actions_skip_existing_and_odd_estimates():
    raw = json.dumps({"actions": [{"title": "Read Acts"}, {"title": "Buy a journal", "est_min": 15}, {"title": "Set alarm", "est_min": 7}]})
    assert parse_part_actions(raw, {"read acts"}) == [{"title": "Buy a journal", "est_min": 15}, {"title": "Set alarm", "est_min": None}]


# --- endpoints -------------------------------------------------------------------------------------------------

def test_ideas_fall_back_to_the_model_without_links_when_search_is_off(client, monkeypatch):
    seen = llm(monkeypatch, {"ideas": [{"title": "Pray with your wife at night", "why": "Couples who do", "source_url": "https://example.com/x"}]})
    res = client.post("/api/ai/project/ideas", json={"project_id": "p1"})
    assert res.status_code == 200
    assert res.json() == {"searched": False, "ideas": [{"title": "Pray with your wife at night", "why": "Couples who do", "source_title": None, "source_url": None}]}
    assert "Result (what it looks like when he has it): I am a man" in seen["user"]
    assert "He believes he'll reach it by: 2027-02-28" in seen["user"]
    assert "- Read Acts (idea)" in seen["user"] and "- Read the happiness book (maybe)" in seen["user"]
    assert "his words: Meet with Chad" in seen["user"]


def test_ideas_use_the_search_answer_with_links(client, monkeypatch):
    monkeypatch.setattr(api, "_search_llm", lambda *a, **k: json.dumps({"ideas": [{"title": "Use a Bible reading plan", "why": "w", "source_title": "Plan", "source_url": "https://www.bible.com/plans"}]}))
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: (_ for _ in ()).throw(AssertionError("no fallback")))
    res = client.post("/api/ai/project/ideas", json={"project_id": "p1"})
    assert res.json()["searched"] is True and res.json()["ideas"][0]["source_url"] == "https://www.bible.com/plans"


def test_search_tool_request(monkeypatch):
    sent = {}

    class R:
        status_code = 200
        text = ""

        def json(self):
            return {"choices": [{"message": {"content": "{}"}}]}

    def post(url, headers, json, timeout):
        sent.update(url=url, body=json)
        return R()

    monkeypatch.setenv("AI_GATEWAY_API_KEY", "k")
    monkeypatch.setattr(api.httpx, "post", post)
    assert api._search_llm("sys", "user", 100, 5) == "{}"
    assert sent["body"]["tools"] == [{"type": "vercel:perplexity_search", "config": {"max_results": 6}}]
    assert sent["body"]["tool_choice"] == "required"
    monkeypatch.delenv("AI_GATEWAY_API_KEY")
    assert api._search_llm("sys", "user", 100, 5) is None


def test_sharpen_only_this_projects_open_items(client, monkeypatch):
    seen = llm(monkeypatch, {"actions": [{"id": "i1", "title": "Read a chapter of Acts each weekday", "kind": "practice", "repeat": "weekdays"},
                                         {"id": "i5", "title": "done one"}]})
    res = client.post("/api/ai/project/sharpen-ideas", json={"project_id": "p1", "ids": ["i1", "i5", "nope"]})
    assert [a["id"] for a in res.json()["actions"]] == ["i1"]
    assert seen["user"].endswith("Sharpen these (id first):\n- [i1] Read Acts (idea)")
    assert client.post("/api/ai/project/sharpen-ideas", json={"project_id": "p1", "ids": ["nope"]}).status_code == 400


def test_group_sends_only_musts_and_maybes(client, monkeypatch):
    seen = llm(monkeypatch, {"note": "n", "groups": [{"name": "People", "why": "w", "ids": ["i3", "i4"]}]})
    res = client.post("/api/ai/project/group", json={"project_id": "p1"})
    assert res.json() == {"note": "n", "groups": [{"name": "People", "why": "w", "ids": ["i3", "i4"]}]}
    listed = seen["user"].split("Group these (id first):\n")[1]
    assert "[i3]" in listed and "[i4]" in listed and "[i1]" not in listed and "[i5]" not in listed


def test_actions_for_one_part(client, monkeypatch):
    seen = llm(monkeypatch, {"actions": [{"title": "Buy a journal", "est_min": 15}]})
    res = client.post("/api/ai/project/actions", json={"project_id": "p1", "part": "Daily practice"})
    assert res.json() == {"actions": [{"title": "Buy a journal", "est_min": 15}]}
    assert seen["user"].endswith("Suggest actions for this part: Daily practice")


def test_unknown_project_is_404(monkeypatch):
    monkeypatch.setattr(api, "rest", FakeRest(None))
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        res = TestClient(app).post("/api/ai/project/group", json={"project_id": "p1"})
    finally:
        app.dependency_overrides.clear()
    assert res.status_code == 404


def test_unusable_answers_are_502(client, monkeypatch):
    llm(monkeypatch, "sorry")
    for path, body in [("ideas", {}), ("sharpen-ideas", {"ids": ["i1"]}), ("group", {}), ("actions", {"part": "Daily practice"})]:
        res = client.post(f"/api/ai/project/{path}", json={"project_id": "p1", **body})
        assert res.status_code == 502, path
