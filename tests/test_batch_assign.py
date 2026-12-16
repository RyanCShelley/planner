from api.index import parse_batch_assign

TASKS = {"t1", "t2", "t3"}
BATCHES = {"b-home", "b-money"}


def test_keeps_known_tasks_and_batches_once():
    raw = '''```json
{"items": [
  {"taskId": "t1", "batchId": "b-home", "reason": "Household supply"},
  {"taskId": "t1", "batchId": "b-money", "reason": "dup"},
  {"taskId": "t2", "batchId": "b-money", "reason": "  Personal   finance "}
]}
```'''
    assert parse_batch_assign(raw, TASKS, BATCHES) == [
        {"taskId": "t1", "suggestedBatchId": "b-home", "reason": "Household supply"},
        {"taskId": "t2", "suggestedBatchId": "b-money", "reason": "Personal finance"},
    ]


def test_drops_unknown_ids_and_made_up_batches():
    raw = '{"items": [{"taskId": "zz", "batchId": "b-home"}, {"taskId": "t3", "batchId": "Hobbies"}, "junk"]}'
    assert parse_batch_assign(raw, TASKS, BATCHES) == []


def test_unusable_answer_suggests_nothing():
    assert parse_batch_assign("sorry", TASKS, BATCHES) == []
    assert parse_batch_assign('["b-home"]', TASKS, BATCHES) == []
