from fastapi.testclient import TestClient

import api.index as api
from api.index import app, current_token, parse_chunks

# Ryan's real dump from 2026-11-30: one ~720-character paragraph, which the old 500-char-per-line cap rejected.
PARAGRAPH = (
    "So I've started researching the Church Fathers. I've been reading the Didache. I've been reading the Book of Acts. "
    "I've just got another book on writings of the Apostolic Fathers. Probably need to synchronize those, see what the "
    "early Christians did. I also need to finish that book on joy from Chad. Maybe look at the other book on happiness "
    "from the same guy that I have the book on Heaven about. Then I guess I should probably put together a plan, get it "
    "installed, maybe repeatable habits within Helm so that I actually start to do them."
)
ANSWER = (
    '```json\n{"chunks": [{"title": "Early Church study", "items": ["Keep reading the Didache", "Keep reading Acts", '
    '"Read the Apostolic Fathers book", "Compare what the early Christians did"]}, {"title": "Books to finish", '
    '"items": ["Finish Chad\'s book on joy", "Look at his book on happiness"]}, {"title": "Make it a habit", '
    '"items": ["Put together a reading plan", "Set up repeating actions in Helm"]}]}\n```'
)


def test_parse_strips_fences_and_keeps_groups():
    chunks = parse_chunks(ANSWER)
    assert [c["title"] for c in chunks] == ["Early Church study", "Books to finish", "Make it a habit"]
    assert sum(len(c["items"]) for c in chunks) == 8


def test_parse_drops_empty_and_rejects_garbage():
    # Plain strings (older answers) still parse, as the person's own actions.
    assert parse_chunks('{"chunks": [{"title": "A", "items": ["  "]}, {"items": ["Do it"]}]}') == [
        {"title": "Actions", "why": "", "items": [{"title": "Do it", "detail": "", "from": "", "added": False, "est_min": None}]}
    ]
    assert parse_chunks("Sure! Here are your chunks") == []
    assert parse_chunks('["not", "an", "object"]') == []


def test_paragraph_dump_is_sent_whole_and_chunked(monkeypatch):
    seen = {}

    def fake_llm(task, system, user_content, max_tokens=1024, **kw):
        seen["content"] = user_content
        return ANSWER

    monkeypatch.setattr(api, "_call_llm", fake_llm)
    monkeypatch.setattr(api, "guidance_for", lambda *a, **k: "")
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        r = TestClient(app).post("/api/ai/chunk", json={"project_title": "Church Fathers", "text": PARAGRAPH})
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 200
    assert len(r.json()["chunks"]) == 3
    assert PARAGRAPH in seen["content"]


def test_unusable_answer_is_an_error_not_one_blob(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: "I can't do that")
    monkeypatch.setattr(api, "guidance_for", lambda *a, **k: "")
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        r = TestClient(app).post("/api/ai/chunk", json={"project_title": "p", "text": PARAGRAPH})
    finally:
        app.dependency_overrides.clear()
    assert r.status_code == 502
    assert "couldn't chunk" in r.json()["detail"]


def test_chunk_reads_the_persons_instructions(monkeypatch):
    seen = {}

    def fake_llm(task, system, user_content, **kw):
        seen["system"] = system
        return ANSWER

    monkeypatch.setattr(api, "_call_llm", fake_llm)
    monkeypatch.setattr(api, "guidance_for", lambda *a, **k: "INSTRUCTIONS: start every action with a verb")
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        TestClient(app).post("/api/ai/chunk", json={"project_title": "p", "text": PARAGRAPH})
    finally:
        app.dependency_overrides.clear()
    assert seen["system"].startswith(api.CHUNK_SYSTEM)
    assert seen["system"].endswith("INSTRUCTIONS: start every action with a verb")


# The expanded shape: Helm turns rough points into defined actions and marks the ones it worked out.
EXPANDED = """{"chunks": [{"title": "Website basics", "why": "Know what the site needs before anyone builds it.",
 "items": [
  {"title": "List the 5 pages the site needs", "detail": "Write page names and one line each. Done = a list of 5.",
   "from": "website stuff", "added": true, "est_min": 30},
  {"title": "Email Mark about the logo", "detail": "Ask for the final files.", "from": "email Mark about the logo",
   "added": false, "est_min": 10},
  {"title": "Pick a theme", "detail": "", "from": "", "added": "yes", "est_min": "lots"},
  {"title": "", "detail": "no title is dropped"}
 ]}]}"""


def test_parse_keeps_definitions_source_and_flags():
    [chunk] = parse_chunks(EXPANDED)
    assert chunk["why"] == "Know what the site needs before anyone builds it."
    first, second, third = chunk["items"]
    assert first == {
        "title": "List the 5 pages the site needs",
        "detail": "Write page names and one line each. Done = a list of 5.",
        "from": "website stuff",
        "added": True,
        "est_min": 30,
    }
    assert second["added"] is False and second["est_min"] == 15  # snapped to the nearest step
    assert third["added"] is False and third["est_min"] is None  # only a real true counts; junk estimate dropped


def test_prompt_asks_for_expansion_without_invented_facts():
    s = api.CHUNK_SYSTEM
    for phrase in ("expand each point", "Never invent facts", "detail", "added", "est_min", "why"):
        assert phrase in s
