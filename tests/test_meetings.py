from api.index import is_declined, is_meeting

ME = {"email": "me@example.com", "self": True, "responseStatus": "accepted"}
DARIA = {"email": "daria@example.com", "responseStatus": "accepted"}
ROOM = {"email": "room@resource.calendar.google.com", "resource": True}
TIMED = {"dateTime": "2026-11-24T10:00:00-05:00"}


def test_event_with_another_person_is_a_meeting():
    assert is_meeting({"start": TIMED, "attendees": [ME, DARIA]})


def test_solo_blocks_are_not_meetings():
    assert not is_meeting({"summary": "Deep", "start": TIMED})
    assert not is_meeting({"summary": "Email", "start": TIMED, "attendees": [ME]})
    assert not is_meeting({"summary": "Focus", "start": TIMED, "attendees": [ME, ROOM]})


def test_all_day_and_special_types_are_not_meetings():
    assert not is_meeting({"summary": "SMA Closed", "start": {"date": "2026-11-26"}, "attendees": [ME, DARIA]})
    for kind in ("outOfOffice", "focusTime", "workingLocation"):
        assert not is_meeting({"start": TIMED, "eventType": kind, "attendees": [ME, DARIA]})


def test_declined_is_not_a_meeting():
    assert not is_meeting({"start": TIMED, "attendees": [{**ME, "responseStatus": "declined"}, DARIA]})


def test_declined_is_only_my_own_answer():
    assert is_declined({"attendees": [{**ME, "responseStatus": "declined"}, DARIA]})
    assert not is_declined({"attendees": [ME, {**DARIA, "responseStatus": "declined"}]})
    assert not is_declined({})
