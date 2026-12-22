"""Unit tests for Part 5 Workday wrap suggestions & Daily review Tonight summary (api/wrap.py)."""

from datetime import date

from fastapi.testclient import TestClient

from api import index as api
from api.wrap import (
    extract_evening_events,
    fallback_tonight_line,
    next_working_days,
    parse_wrap_suggestions,
    suggest_fallback_dates,
)

client = TestClient(api.app)


def test_next_working_days_skips_weekends_and_days_off():
    # 2026-12-24 is Thursday; Dec 25 is a day off; Dec 26-27 weekend -> next workday is Mon Dec 28
    days_off = [{"start_date": "2026-12-25", "end_date": "2026-12-25", "label": "Christmas"}]
    got = next_working_days(date(2026, 12, 24), days_off, count=2)
    assert got == ["2026-12-28", "2026-12-29"]


def test_suggest_fallback_dates_spreads_overflow():
    items = [{"id": f"i{n}", "title": f"Task {n}"} for n in range(5)]
    got = suggest_fallback_dates(items, date(2026, 12, 21), [])
    assert got["i0"] == "2026-12-22"
    assert got["i1"] == "2026-12-22"
    assert got["i2"] == "2026-12-23"
    assert got["i3"] == "2026-12-23"
    assert got["i4"] == "2026-12-24"


def test_parse_wrap_suggestions_validates_ids_and_min_date():
    raw = '```json\n{"suggestions": {"a": "2026-12-23", "b": "2026-12-20", "evil": "2026-12-23"}}\n```'
    got = parse_wrap_suggestions(raw, valid_ids={"a", "b"}, min_day="2026-12-23")
    assert got == {"a": "2026-12-23"}


def test_extract_evening_events_and_fallback_tonight():
    events = [
        {"title": "Standup", "start": "2026-12-22T09:00:00-05:00", "all_day": False, "declined": False},
        {"title": "Holiday", "start": "2026-12-22", "all_day": True, "declined": False},
        {"title": "Declined dinner", "start": "2026-12-22T18:30:00-05:00", "all_day": False, "declined": True},
        {"title": "Tomorrow dinner", "start": "2026-12-23T18:00:00-05:00", "all_day": False, "declined": False},
        {"title": "Family dinner", "start": "2026-12-22T18:00:00-05:00", "all_day": False, "declined": False},
    ]
    evening = extract_evening_events(events, "2026-12-22")
    assert [e["title"] for e in evening] == ["Family dinner"]
    assert "Family dinner at 6 PM" in fallback_tonight_line(evening)
    assert "No events" in fallback_tonight_line([])


def test_prompt_wanted_and_message_for_review():
    # Daily review runs on weekends too (Saturday 2026-12-26), while wrap/morning are weekday-only.
    assert api.prompt_wanted({"kind": "review", "day": "2026-12-26"}) is True
    assert api.prompt_wanted({"kind": "evening", "day": "2026-12-26"}) is False
    title, body, url = api.prompt_message({"kind": "review", "day": "2026-12-26"})
    assert title == "Daily review"
    assert url == "/helm?review=1"


def test_wrap_endpoints_require_auth():
    assert client.post("/api/wrap/suggest", json={"day": "2026-12-22"}).status_code == 401
    assert client.post("/api/review/tonight", json={"day": "2026-12-22"}).status_code == 401
