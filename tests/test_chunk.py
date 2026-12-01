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
    assert parse_chunks('{"chunks": [{"title": "A", "items": ["  "]}, {"items": ["Do it"]}]}') == [
        {"title": "Actions", "items": ["Do it"]}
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
