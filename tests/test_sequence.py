from api.index import parse_sequence

ACTIONS = [
    {"key": "a1", "id": "id-ask", "chunk": "Gym schedule"},
    {"key": "a2", "id": "id-block", "chunk": "Gym schedule"},
    {"key": "a3", "id": "id-caliber", "chunk": ""},
    {"key": "a4", "id": "id-scale", "chunk": ""},
    {"key": "a5", "id": "id-meal", "chunk": "Nutrition"},
]


def test_plan_maps_keys_to_ids_and_shelves_maybes():
    raw = (
        '```json\n{"take": "4 must, 1 maybe.", "order_note": "Gym first, then food.",'
        '"verdicts": [{"id": "a1", "verdict": "must", "why": "Nothing else can happen first."},'
        '{"id": "a2", "verdict": "must", "why": "Makes the time real."},'
        '{"id": "a3", "verdict": "must", "why": "Free nutrition help."},'
        '{"id": "a4", "verdict": "maybe", "why": "The old scale works."},'
        '{"id": "a5", "verdict": "must", "why": "Holds weight."}],'
        '"chunks": [{"name": "Gym schedule", "why": "Time first.", "ids": ["a1", "a2", "a4"]},'
        '{"name": "Nutrition", "why": "Once the routine holds.", "ids": ["a3", "a5", "zz"]}],'
        '"waits": [{"id": "a2", "on": "a1"}, {"id": "a5", "on": "a3"}, {"id": "a4", "on": "a1"}]}\n```'
    )
    plan = parse_sequence(raw, ACTIONS)
    assert plan["take"] == "4 must, 1 maybe."
    assert [c["name"] for c in plan["chunks"]] == ["Gym schedule", "Nutrition"]
    # The maybe is left out of the order, and unknown ids are dropped.
    assert plan["chunks"][0]["ids"] == ["id-ask", "id-block"]
    assert plan["chunks"][1]["ids"] == ["id-caliber", "id-meal"]
    assert {v["id"]: v["maybe"] for v in plan["verdicts"]}["id-scale"] is True
    # A maybe can't wait on anything (it isn't in the order).
    assert plan["waits"] == [{"id": "id-block", "on": "id-ask"}, {"id": "id-meal", "on": "id-caliber"}]


def test_forgotten_actions_are_placed_and_loops_dropped():
    raw = (
        '{"verdicts": [{"id": "a1", "verdict": "must"}, {"id": "a2", "verdict": "must"}],'
        '"chunks": [{"name": "gym schedule", "ids": ["a1", "a2"]}],'
        '"waits": [{"id": "a1", "on": "a2"}, {"id": "a2", "on": "a1"}, {"id": "a1", "on": "a1"}]}'
    )
    plan = parse_sequence(raw, ACTIONS)
    placed = [i for c in plan["chunks"] for i in c["ids"]]
    # Every action lands somewhere exactly once; ones without a verdict count as must.
    assert sorted(placed) == sorted(a["id"] for a in ACTIONS)
    assert len(placed) == len(set(placed))
    names = [c["name"] for c in plan["chunks"]]
    assert names == ["gym schedule", "Other", "Nutrition"]
    # a1 -> a2 -> a1 is a loop: one side is dropped so nothing waits forever.
    assert len(plan["waits"]) == 1


def test_garbage_is_rejected():
    assert parse_sequence("Sure, here is the order", ACTIONS) is None
    assert parse_sequence('{"verdicts": []}', ACTIONS) is None
    assert parse_sequence('["a1"]', ACTIONS) is None
