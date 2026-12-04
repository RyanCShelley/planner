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
