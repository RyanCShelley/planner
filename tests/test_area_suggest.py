import api.index as api
from api.index import parse_area_suggestions

AREAS = [{"id": "a1", "name": "Faith"}, {"id": "a2", "name": "Field & Function"}, {"id": "a3", "name": "General"}]
ITEMS = [{"id": "i1", "title": "Prep Sunday lesson"}, {"id": "i2", "title": "Send invoice"}, {"id": "i3", "title": "???"}]


def test_maps_names_to_ids_case_insensitively():
    raw = '{"i1": "faith", "i2": "Field & Function "}'
    assert parse_area_suggestions(raw, ITEMS, AREAS) == [
        {"id": "i1", "area_id": "a1", "area": "Faith"},
        {"id": "i2", "area_id": "a2", "area": "Field & Function"},
    ]


def test_drops_unknown_areas_ids_and_non_strings():
    raw = '```json\n{"i1": "Hobbies", "zz": "Faith", "i3": null}\n```'
    assert parse_area_suggestions(raw, ITEMS, AREAS) == []


def test_unusable_answer_files_nothing():
    assert parse_area_suggestions("sorry", ITEMS, AREAS) == []
    assert parse_area_suggestions('["Faith"]', ITEMS, AREAS) == []


def test_work_is_marked_only_when_helm_is_sure_and_a_chosen_area_is_kept():
    items = [{**ITEMS[0], "area_id": None}, {**ITEMS[1], "area_id": "a2"}, {**ITEMS[2], "area_id": None}]
    raw = '{"i1": {"area": "Faith", "work": false}, "i2": {"area": "General", "work": true}, "i3": {"area": "Hobbies", "work": "yes"}}'
    assert parse_area_suggestions(raw, items, AREAS) == [
        {"id": "i1", "area_id": "a1", "area": "Faith"},
        {"id": "i2", "work": True},  # his own area stays
    ]


class FakeCapture:
    """The service client a watch or Gmail capture is saved with."""

    def __init__(self, connected):
        self.connected, self.patched = connected, []

    def get(self, path, params=None):
        rows = [{"user_id": "u1"}] if path == "/work_brief_settings" and self.connected else []
        return type("R", (), {"is_success": True, "json": lambda _: rows})()

    def patch(self, path, params=None, json=None):
        self.patched.append((params, json))


def test_watch_and_gmail_captures_are_sorted_into_work(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: '{"i1": {"work": false}, "i2": {"work": true}}')
    c = FakeCapture(connected=True)
    api.sort_work(c, "u1", ITEMS)
    assert c.patched == [({"id": "in.(i2)", "user_id": "eq.u1"}, {"work": True})]


def test_sorting_never_breaks_a_capture_and_needs_teamwork(monkeypatch):
    def down(*a, **k):
        raise RuntimeError("model is down")

    monkeypatch.setattr(api, "_call_llm", down)
    c = FakeCapture(connected=True)
    api.sort_work(c, "u1", ITEMS)
    assert c.patched == []
    called = []
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: called.append(1))
    api.sort_work(FakeCapture(connected=False), "u1", ITEMS)
    assert not called
