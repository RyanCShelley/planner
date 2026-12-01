import pytest
from fastapi import HTTPException

from api.index import can_delete_event, can_write_calendar, split_event_id

ME = {"email": "me@x.com", "self": True}


def test_write_scope_detection():
    assert not can_write_calendar(None)
    assert not can_write_calendar("openid https://www.googleapis.com/auth/calendar.readonly")
    assert can_write_calendar("https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events")
    assert can_write_calendar("https://www.googleapis.com/auth/calendar")


def test_split_event_id_keeps_calendar_ids_with_colons_and_at():
    assert split_event_id("me@x.com:abc_20261201T150000Z") == ("me@x.com", "abc_20261201T150000Z")
    assert split_event_id("c_123@group.calendar.google.com:ev1") == ("c_123@group.calendar.google.com", "ev1")
    with pytest.raises(HTTPException):
        split_event_id("nocolon")


def test_solo_own_event_can_be_deleted():
    assert can_delete_event({"summary": "Deep", "organizer": ME}, "owner")
    assert can_delete_event({"summary": "Deep", "organizer": ME, "attendees": [ME, {"email": "room@r", "resource": True}]}, "writer")


def test_meetings_and_other_peoples_events_are_never_deleted():
    meeting = {"organizer": ME, "attendees": [ME, {"email": "beth@x.com"}]}
    assert not can_delete_event(meeting, "owner")
    assert not can_delete_event({"organizer": {"email": "beth@x.com"}}, "owner")  # invited copy
    assert not can_delete_event({"summary": "Beth OOO", "organizer": ME}, "reader")  # a calendar shared with me
    assert not can_delete_event({"eventType": "workingLocation", "organizer": ME}, "owner")


def test_slot_event_is_busy_in_ryans_zone_and_marked_as_helms():
    from api.index import is_helm_slot_event, slot_event_body

    body = slot_event_body({"id": "b1", "name": "Write chapter 3", "date": "2026-12-02", "start_time": "15:00:00", "length_min": 90})
    assert body["summary"] == "Write chapter 3"
    assert body["start"] == {"dateTime": "2026-12-02T15:00:00", "timeZone": "America/New_York"}
    assert body["end"] == {"dateTime": "2026-12-02T16:30:00", "timeZone": "America/New_York"}
    assert body["transparency"] == "opaque"  # shows as busy
    assert body["reminders"] == {"useDefault": False}
    assert is_helm_slot_event(body)
    assert not is_helm_slot_event({"summary": "Deep"})
