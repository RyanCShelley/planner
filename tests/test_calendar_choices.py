from fastapi.testclient import TestClient

import api.index as api


def chosen(**kw):
    return {"event": set(), "series": set(), "calendar": set(), "show": set(), **kw}


CALS = [{"id": "me@x.com", "summary": "Ryan", "selected": True, "primary": True},
        {"id": "choir@g", "summary": "Jr Choir", "selected": True},
        {"id": "holidays@g", "summary": "Holidays"}]


def ids(calendars):
    return [c["id"] for c in calendars]


def test_calendars_follow_google_until_he_says_otherwise():
    assert ids(api.shown_calendars(CALS, chosen())) == ["me@x.com", "choir@g"]
    assert ids(api.shown_calendars(CALS, chosen(calendar={"choir@g"}))) == ["me@x.com"]
    assert ids(api.shown_calendars(CALS, chosen(show={"holidays@g"}))) == ["me@x.com", "choir@g", "holidays@g"]


def test_turning_every_ticked_calendar_off_shows_nothing_rather_than_everything():
    assert api.shown_calendars(CALS, chosen(calendar={"me@x.com", "choir@g"})) == []


def test_all_calendars_show_when_google_has_none_ticked():
    assert ids(api.shown_calendars([{"id": "a"}, {"id": "b"}], chosen())) == ["a", "b"]


def test_hidden_events_match_copies_and_split_series():
    assert api.is_hidden_event("me@x.com:choir_1", "me@x.com:choir", chosen(series={"choir"}))
    assert api.is_hidden_event("fam@x.com:choir_1", "fam@x.com:choir_R20270105T230000Z", chosen(series={"choir"}))
    assert api.is_hidden_event("me@x.com:e1", None, chosen(event={"e1"}))
    assert not api.is_hidden_event("me@x.com:e2", None, chosen(event={"e1"}, series={"choir"}))


class Reply:
    is_success, status_code = True, 200

    def __init__(self, body):
        self.body = body

    def json(self):
        return self.body

    def raise_for_status(self):
        return None


def test_events_and_the_list_of_calendars_follow_his_choices(monkeypatch):
    asked = []
    events = {"me@x.com": [{"id": "choir_1", "recurringEventId": "choir", "summary": "Jr choir"}, {"id": "e1", "summary": "Dentist"}]}
    for e in events["me@x.com"]:
        e.update(start={"dateTime": "2026-12-28T17:00:00-05:00"}, end={"dateTime": "2026-12-28T18:00:00-05:00"})

    class Google:
        def __init__(self, **kw): ...
        def __enter__(self): return self
        def __exit__(self, *a): return None

        def get(self, url, **kw):
            asked.append(url)
            if url.endswith("calendarList"):
                return Reply({"items": CALS})
            return Reply({"items": events.get("me@x.com") if "me%40x.com" in url else []})

    class Rest(Google):
        def get(self, url, **kw):
            return Reply([{"scope": "calendar", "key": "choir@g"}, {"scope": "series", "key": "me@x.com:choir"}])

    monkeypatch.setattr(api, "_google_session", lambda token: ("at", {"scope": ""}))
    monkeypatch.setattr(api, "rest", lambda token: Rest())
    monkeypatch.setattr(api.httpx, "Client", Google)
    monkeypatch.setattr(api.httpx, "get", Google().get)
    api.app.dependency_overrides[api.current_token] = lambda: "t"
    try:
        client = TestClient(api.app)
        got = client.get("/api/calendar/events?start=2026-12-28&end=2026-12-28").json()
        assert [e["title"] for e in got["events"]] == ["Dentist"]
        assert not any("choir" in url for url in asked)
        listed = client.get("/api/calendar/calendars").json()["calendars"]
        assert [(c["name"], c["shown"]) for c in listed] == [("Ryan", True), ("Holidays", False), ("Jr Choir", False)]
    finally:
        api.app.dependency_overrides.clear()


def test_a_failed_read_of_his_choices_keeps_the_calendar(monkeypatch):
    def down(token):
        raise api.httpx.ConnectError("down")
    monkeypatch.setattr(api, "rest", down)
    assert api.calendar_choices("t") == chosen()
