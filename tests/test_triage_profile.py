import pytest
from fastapi import HTTPException

import api.index as api


class Res:
    def __init__(self, data, ok=True):
        self._data, self.is_success = data, ok

    def json(self):
        return self._data

    def raise_for_status(self):
        pass


class FakeDB:
    """Just enough of PostgREST for the profile code: tables as lists, eq./neq. filters, version ordering."""

    def __init__(self, feedback, profiles=()):
        self.tables = {
            "triage_feedback": list(feedback),
            "triage_profiles": [dict(p) for p in profiles],
            "areas": [{"name": "Faith"}, {"name": "General"}],
            "projects": [{"title": "Sunday Music"}],
            "goals": [],
            "helm_context": [],
        }

    def _match(self, row, params):
        for k, v in params.items():
            if k in ("select", "order", "limit"):
                continue
            op, _, val = v.partition(".")
            if op == "eq" and str(row.get(k)) != val:
                return False
            if op == "neq" and str(row.get(k)) == val:
                return False
        return True

    def get(self, path, params=None):
        params = params or {}
        rows = [r for r in self.tables[path.strip("/")] if self._match(r, params)]
        if params.get("order", "").startswith("version"):
            rows.sort(key=lambda r: r["version"], reverse=True)
        return Res(rows[: int(params.get("limit", 10_000))])

    def patch(self, path, params=None, json=None):
        for r in self.tables[path.strip("/")]:
            if self._match(r, params or {}):
                r.update(json)
        return Res([])

    def post(self, path, json=None):
        row = {"status": "draft", **json}
        self.tables[path.strip("/")].append(row)
        return Res([row])


def fb(title, edited=False):
    return {"title": title, "edited": edited, "suggested": {"type": "task", "area": "General"}, "chosen": {"type": "task", "area": "Faith", "target": "Sunday Music", "est_min": 15}}


def test_organize_context_uses_only_approved_rules_and_puts_similar_decisions_first():
    db = FakeDB(
        [fb("Pay invoice"), fb("Email church music people", True)],
        [{"version": 1, "rules": ["Approved rule"], "status": "approved"}, {"version": 2, "rules": ["Draft rule"], "status": "draft"}],
    )
    text = api.triage_context(db, ["Church music setlist"])
    assert "- Approved rule" in text and "Draft rule" not in text
    assert text.index("Filing rules") < text.index("How this person filed")
    examples = [line for line in text.splitlines() if line.startswith('- "')]
    assert examples[0].startswith('- "Email church music people"')


def test_organize_context_without_rules_or_history_is_empty():
    assert api.triage_context(FakeDB([]), ["anything"]) == ""


def test_distill_needs_enough_decisions():
    with pytest.raises(HTTPException) as e:
        api.distill_profile(FakeDB([fb(f"t{i}") for i in range(api.PROFILE_MIN_DECISIONS - 1)]))
    assert e.value.status_code == 409


def test_distill_writes_a_new_draft_and_discards_the_old_one(monkeypatch):
    seen = {}

    def fake_llm(task, system, user_content, **kw):
        seen.update(task=task, user=user_content)
        return '{"rules": ["Church music emails → task · Faith · Sunday Music · 15 min"]}'

    monkeypatch.setattr(api, "_call_llm", fake_llm)
    db = FakeDB(
        [fb(f"Church music {i}") for i in range(12)],
        [{"version": 1, "rules": ["My own rule"], "status": "approved"}, {"version": 2, "rules": ["old"], "status": "draft"}],
    )
    row = api.distill_profile(db)
    assert seen["task"] == "profile"
    assert "- My own rule" in seen["user"]  # current approved rules are sent so they can be kept
    assert row == {"status": "draft", "version": 3, "rules": ["Church music emails → task · Faith · Sunday Music · 15 min"], "decisions": 12}
    statuses = {p["version"]: p["status"] for p in db.tables["triage_profiles"]}
    assert statuses == {1: "approved", 2: "discarded", 3: "draft"}


def test_distill_reports_an_unusable_answer(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: "sorry")
    with pytest.raises(HTTPException) as e:
        api.distill_profile(FakeDB([fb(f"t{i}") for i in range(12)]))
    assert e.value.status_code == 502
