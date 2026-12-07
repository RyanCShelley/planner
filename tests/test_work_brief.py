"""Teamwork work brief: parsing Teamwork's v3 JSON, @mention detection, the weekday schedule, and the endpoints."""

from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

import api.index as api

client = TestClient(api.app)
SITE = "smamarketing.teamwork.com"
ME = 157449

# Shapes recorded from Teamwork's v3 API (trimmed).
TASKS = {
    "tasks": [
        {"id": 1, "name": "Growth Actions Report", "dueDate": "2026-12-07", "tasklistId": 10, "priority": None},
        {"id": 2, "name": "Biz license", "dueDate": "2026-12-03T00:00:00Z", "tasklistId": 11, "priority": "high"},
        {"id": 3, "name": "Visibility Monitoring", "dueDate": "2026-12-10", "tasklist": {"id": 10, "type": "tasklists"}},
        {"id": 4, "name": "No date", "dueDate": None, "tasklistId": 10},
    ],
    "included": {
        "tasklists": {"10": {"id": 10, "name": "Monthly", "projectId": 500}, "11": {"id": 11, "name": "To Do", "projectId": 501}},
        "projects": {"500": {"id": 500, "name": "OrganicIQ"}, "501": {"id": 501, "name": "SMA Admin"}},
    },
}

MENTION_HTML = (f'<p>Can you check this, <a href="/app/people/{ME}" data-mention="true" class="mention">@Ryan</a>? '
                "The report is late.</p>")
COMMENTS = {
    "comments": [
        {"id": 900, "htmlBody": MENTION_HTML, "postedBy": {"id": 157451, "type": "users"},
         "postedDateTime": "2026-12-07T13:00:00Z", "object": {"id": 1, "type": "tasks"}, "project": {"id": 500, "type": "projects"},
         "meta": {"webLink": f"https://{SITE}/#tasks/1?c=900"}},
        # Ryan's own comment that mentions himself: not a mention for him.
        {"id": 901, "htmlBody": MENTION_HTML, "postedBy": {"id": ME}, "object": {"id": 1, "type": "tasks"}},
        # Mentions someone else whose id starts with Ryan's.
        {"id": 902, "htmlBody": f'<a href="/app/people/{ME}0">@Other</a>', "postedBy": {"id": 157451}},
        # No link from Teamwork: built from the task id.
        {"id": 903, "htmlBody": MENTION_HTML, "postedBy": {"id": 157450}, "object": {"id": 3, "type": "tasks"},
         "postedDateTime": "2026-12-06T09:00:00Z"},
    ],
    "included": {
        "users": {"157451": {"id": 157451, "firstName": "Jess", "lastName": "Lee"}, "157450": {"id": 157450, "firstName": "Al"}},
        "projects": {"500": {"id": 500, "name": "OrganicIQ"}},
        "tasks": {"1": {"id": 1, "name": "Growth Actions Report"}},
    },
}
MESSAGES = {
    "messages": [
        {"id": 77, "title": "Shield report", "body": '<div><span class="atwho-inserted">@rshelley</span> see this</div>',
         "author": {"id": 157451}, "project": {"id": 500}, "createdAt": "2026-12-07T12:00:00Z",
         "meta": {"webLink": f"https://{SITE}/app/messages/77"}},
        {"id": 78, "title": "Other", "body": "<div>@hannal hi</div>", "author": {"id": 157451}},
    ],
}


def test_site_is_normalised_and_limited_to_teamwork():
    assert api.teamwork_site("https://SMAmarketing.teamwork.com/app/home") == SITE
    assert api.teamwork_site("acme.eu.teamwork.com") == "acme.eu.teamwork.com"
    for bad in ["evil.com", "teamwork.com.evil.com", "http://169.254.169.254", "a.teamwork.com@evil.com", ""]:
        with pytest.raises(api.HTTPException):
            api.teamwork_site(bad)


def test_tasks_are_sorted_and_classified():
    rows = api.brief_tasks(TASKS, SITE, date(2026, 12, 7))
    assert [(r["id"], r["when"]) for r in rows] == [(2, "overdue"), (1, "today"), (3, "upcoming")]
    assert rows[0]["project"] == "SMA Admin" and rows[2]["project"] == "OrganicIQ"
    assert rows[1]["url"] == f"https://{SITE}/app/tasks/1"


def test_mentions_by_profile_link_or_handle():
    assert api.is_mention(MENTION_HTML, ME, None)
    assert not api.is_mention(f'<a href="/app/people/{ME}0">x</a>', ME, None)
    assert api.is_mention("<span>@RShelley</span> ok", ME, "rshelley")
    assert not api.is_mention("@rshelley2 ok", ME, "rshelley")
    assert not api.is_mention(None, ME, "rshelley")


def test_brief_mentions_skip_own_and_other_people():
    rows = api.brief_mentions(COMMENTS, MESSAGES, SITE, ME, "rshelley")
    assert [r["id"] for r in rows] == ["comment-900", "message-77", "comment-903"]
    first = rows[0]
    assert first["from"] == "Jess Lee" and first["on"] == "Growth Actions Report" and first["project"] == "OrganicIQ"
    assert first["text"].startswith("Can you check this, @Ryan?")
    assert first["url"] == f"https://{SITE}/#tasks/1?c=900"
    assert rows[2]["url"] == f"https://{SITE}/app/tasks/3?c=903"
    assert rows[1]["on"] == "Shield report" and rows[1]["url"].endswith("/app/messages/77")


def test_weekdays_only_at_six_eastern():
    mon_630 = datetime(2026, 12, 7, 6, 30, tzinfo=api.TZ)
    assert api.brief_run_due(mon_630)
    assert not api.brief_run_due(mon_630.replace(hour=5))  # the off-by-an-hour DST call
    assert not api.brief_run_due(datetime(2026, 12, 12, 6, 30, tzinfo=api.TZ))  # Saturday
    assert not api.brief_run_due(datetime(2026, 12, 13, 6, 30, tzinfo=api.TZ), force=True)  # Sunday, even forced
    assert api.brief_run_due(mon_630.replace(hour=9), force=True)


def test_monday_looks_back_over_the_weekend():
    mon = datetime(2026, 12, 7, 6, 30, tzinfo=api.TZ)
    assert api.mentions_since(mon).isoformat() == "2026-12-04T11:00:00+00:00"  # Friday 6 AM EST
    tue = datetime(2026, 12, 8, 6, 30, tzinfo=api.TZ)
    assert api.mentions_since(tue).isoformat() == "2026-12-07T11:00:00+00:00"


def test_summary_falls_back_to_counts(monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("no AI")
    monkeypatch.setattr(api, "_call_llm", boom)
    tasks = api.brief_tasks(TASKS, SITE, date(2026, 12, 7))
    text = api.write_brief(tasks, [])
    assert text == "1 overdue, 1 due today, 1 in the next 7 days, 0 new @mentions."


def test_summary_puts_counts_under_the_ai_lines(monkeypatch):
    seen = {}
    def fake(task, system, user, **k):
        seen["user"] = user
        return "Biz license is overdue."
    monkeypatch.setattr(api, "_call_llm", fake)
    text = api.write_brief(api.brief_tasks(TASKS, SITE, date(2026, 12, 7)), [])
    assert text.splitlines() == ["Biz license is overdue.", "1 overdue, 1 due today, 1 in the next 7 days, 0 new @mentions."]
    assert "url" not in seen["user"]  # only names, projects and dates go to the model


class FakeResponse:
    def __init__(self, status, body):
        self.status_code, self._body = status, body
        self.is_success = status < 400

    def json(self):
        return self._body


def test_fetch_sends_basic_auth_and_merges_pages(monkeypatch):
    calls = []
    def fake_get(url, params=None, auth=None, **k):
        calls.append((url, params, auth))
        if url.endswith("tasks.json"):
            body = TASKS if params["taskFilter"] == "within7" else {"tasks": [TASKS["tasks"][1]], "included": TASKS["included"]}
            return FakeResponse(200, body)
        if url.endswith("comments.json"):
            return FakeResponse(200, COMMENTS)
        return FakeResponse(500, {})  # messages failing doesn't lose the rest
    monkeypatch.setattr(api.httpx, "get", fake_get)
    tasks, mentions = api.fetch_teamwork(SITE, "k3y", ME, None, datetime(2026, 12, 7, 6, 30, tzinfo=api.TZ))
    assert [t["id"] for t in tasks] == [2, 1, 3]
    assert [m["id"] for m in mentions] == ["comment-900", "comment-903"]
    assert all(c[2] == ("k3y", "x") for c in calls)
    assert all(c[0].startswith(f"https://{SITE}/projects/api/v3/") for c in calls)
    assert calls[0][1]["responsiblePartyIds"] == ME


def test_rejected_key_is_a_plain_message(monkeypatch):
    monkeypatch.setattr(api.httpx, "get", lambda *a, **k: FakeResponse(401, {}))
    with pytest.raises(api.TeamworkError, match="didn't accept the API key"):
        api.teamwork_me(SITE, "bad")


def test_me_reads_the_person(monkeypatch):
    body = {"person": {"id": ME, "firstName": "Ryan", "lastName": "Shelley", "userName": "rshelley"}}
    monkeypatch.setattr(api.httpx, "get", lambda *a, **k: FakeResponse(200, body))
    assert api.teamwork_me(SITE, "k") == {"id": ME, "name": "Ryan Shelley", "handle": "rshelley"}


def test_cron_needs_the_secret(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", "s3cret")
    assert client.get("/api/cron/work-brief").status_code == 401
    assert client.get("/api/cron/work-brief", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_cron_skips_off_hours(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", "s3cret")
    monkeypatch.setattr(api, "brief_run_due", lambda now, force=False: False)
    r = client.get("/api/cron/work-brief", headers={"Authorization": "Bearer s3cret"})
    assert r.status_code == 200 and r.json()["made"] == 0 and "skipped" in r.json()


def test_connect_rejects_non_teamwork_hosts(monkeypatch):
    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1", "email": "ryan@test.local"})
    r = client.post("/api/teamwork/connect", json={"site": "evil.example.com", "api_key": "abcdefgh"},
                    headers={"Authorization": "Bearer t"})
    assert r.status_code == 422


def test_mcp_lists_the_work_brief_tool():
    assert "get_work_brief" in api.MCP_TOOLS
