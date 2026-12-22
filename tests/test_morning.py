"""Unit tests for Part 4 Morning brief and Up next selection."""

from fastapi.testclient import TestClient

import api.index as api_mod
from api.morning import fallback_daily_brief, parse_morning_brief, pick_fallback_up_next


def test_pick_fallback_up_next_orders_picks_late_today_and_caps_at_four():
    items = [
        {"id": "later", "title": "Future", "due_date": "2026-12-30", "created_at": "1"},
        {"id": "late", "title": "Overdue", "due_date": "2026-12-20", "created_at": "2"},
        {"id": "today2", "title": "Today 2pm", "due_date": "2026-12-22", "due_time": "14:00:00", "created_at": "3"},
        {"id": "today1", "title": "Today 9am", "due_date": "2026-12-22", "due_time": "09:00:00", "created_at": "4"},
        {"id": "pick", "title": "Top pick", "due_date": "2026-12-22", "picked_for": "2026-12-22", "pick_rank": 1, "created_at": "5"},
        {"id": "sub", "title": "Subtask", "parent_id": "today1", "due_date": "2026-12-22", "created_at": "6"},
        {"id": "done", "title": "Done", "due_date": "2026-12-22", "done_at": "2026-12-22T08:00:00Z", "created_at": "7"},
    ]
    got = pick_fallback_up_next(items, "2026-12-22")
    assert got == ["pick", "late", "today1", "today2"]


def test_parse_morning_brief_allowlists_ids_and_caps_at_four():
    raw = '```json\n{"daily_brief": "Quiet morning ahead. Finish the update before lunch.", "up_next_ids": ["a", "evil", "b", "c", "d", "e"]}\n```'
    brief, ids = parse_morning_brief(raw, valid_ids={"a", "b", "c", "d", "e"})
    assert brief == "Quiet morning ahead. Finish the update before lunch."
    assert ids == ["a", "b", "c", "d"]


def test_fallback_daily_brief_is_clean_prose():
    assert "3 tasks" in fallback_daily_brief(3, 2)
    assert "2 meetings" in fallback_daily_brief(3, 2)
    assert "clear" in fallback_daily_brief(0, 0).lower()


def test_morning_brief_route_requires_auth():
    client = TestClient(api_mod.app)
    assert client.post("/api/morning/brief", json={"day": "2026-12-22"}).status_code == 401
