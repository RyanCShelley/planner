from api.index import parse_batch_assign

TASKS = ["t1", "t2", "t3"]
BATCHES = ["b-home", "b-money"]


def test_maps_numbers_back_to_ids_once_each():
    raw = '''```json
{"items": [
  {"t": 1, "b": 1, "why": "Household supply"},
  {"t": 1, "b": 2, "why": "dup"},
  {"t": "2", "b": "2", "why": "  Personal   finance "}
]}
```'''
    assert parse_batch_assign(raw, TASKS, BATCHES) == [
        {"taskId": "t1", "suggestedBatchId": "b-home", "reason": "Household supply"},
        {"taskId": "t2", "suggestedBatchId": "b-money", "reason": "Personal finance"},
    ]


def test_drops_out_of_range_and_made_up_batches():
    raw = '{"items": [{"t": 9, "b": 1}, {"t": 3, "b": "Hobbies"}, {"t": 0, "b": 1}, "junk"]}'
    assert parse_batch_assign(raw, TASKS, BATCHES) == []


def test_cut_off_answer_keeps_whole_entries():
    # The Dec 17 failure: the answer ran out mid-JSON. Whole entries still count.
    raw = '{"items": [{"t": 1, "b": 1, "why": "Home"}, {"t": 2, "b": 2, "why": "Money"}, {"t": 3, "b": 1, "wh'
    assert [s["taskId"] for s in parse_batch_assign(raw, TASKS, BATCHES)] == ["t1", "t2"]


def test_unusable_answer_suggests_nothing():
    assert parse_batch_assign("sorry", TASKS, BATCHES) == []
    assert parse_batch_assign('["b-home"]', TASKS, BATCHES) == []
