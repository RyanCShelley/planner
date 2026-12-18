from api.index import parse_batch_assign

TASKS = ["t1", "t2", "t3", "t4"]
BATCHES = ["b-home", "b-money"]
NAMES = ["Home & Errands", "Money & Admin"]


def run(raw):
    return parse_batch_assign(raw, TASKS, BATCHES, NAMES)


def test_existing_new_and_unbatched():
    raw = '''```json
{"items": [
  {"t": 1, "b": 1, "why": "Household supply"},
  {"t": 1, "b": 2, "why": "dup"},
  {"t": "2", "new": "GameID Development", "why": "  Same   app "},
  {"t": 3, "new": "gameid development", "why": "Same app"},
  {"t": 4, "why": "One-off"}
]}
```'''
    assert run(raw) == [
        {"taskId": "t1", "suggestedBatchId": "b-home", "suggestedNewBatch": None, "reason": "Household supply"},
        {"taskId": "t2", "suggestedBatchId": None, "suggestedNewBatch": "GameID Development", "reason": "Same app"},
        {"taskId": "t3", "suggestedBatchId": None, "suggestedNewBatch": "GameID Development", "reason": "Same app"},
        {"taskId": "t4", "suggestedBatchId": None, "suggestedNewBatch": None, "reason": "One-off"},
    ]


def test_new_name_matching_an_existing_batch_uses_it():
    assert run('{"items": [{"t": 1, "new": "home & errands"}]}')[0]["suggestedBatchId"] == "b-home"


def test_new_names_are_capped_at_40():
    out = run('{"items": [{"t": 1, "new": "' + "x" * 60 + '"}]}')
    assert len(out[0]["suggestedNewBatch"]) == 40


def test_out_of_range_tasks_dropped_bad_batch_left_unbatched():
    out = run('{"items": [{"t": 9, "b": 1}, {"t": 0, "b": 1}, {"t": 3, "b": "Hobbies"}, "junk"]}')
    assert out == [{"taskId": "t3", "suggestedBatchId": None, "suggestedNewBatch": None, "reason": ""}]


def test_cut_off_answer_keeps_whole_entries():
    raw = '{"items": [{"t": 1, "b": 1, "why": "Home"}, {"t": 2, "new": "AI Development", "why": "AI"}, {"t": 3, "b": 1, "wh'
    assert [s["taskId"] for s in run(raw)] == ["t1", "t2"]


def test_unusable_answer_suggests_nothing():
    assert run("sorry") == []
    assert run('["b-home"]') == []


def test_clustered_answer_groups_and_loose():
    raw = '''{"groups": [
      {"name": "GameID Development", "batch": null, "why": "Same GameID app", "tasks": [2, 3]},
      {"name": "Home & Errands", "batch": 1, "why": "House chore", "tasks": [1]}
    ], "loose": [{"t": 4, "why": "One-off"}]}'''
    assert run(raw) == [
        {"taskId": "t2", "suggestedBatchId": None, "suggestedNewBatch": "GameID Development", "reason": "Same GameID app"},
        {"taskId": "t3", "suggestedBatchId": None, "suggestedNewBatch": "GameID Development", "reason": "Same GameID app"},
        {"taskId": "t1", "suggestedBatchId": "b-home", "suggestedNewBatch": None, "reason": "House chore"},
        {"taskId": "t4", "suggestedBatchId": None, "suggestedNewBatch": None, "reason": "One-off"},
    ]


def test_cluster_named_like_an_existing_batch_joins_it():
    out = run('{"groups": [{"name": "money & admin", "batch": null, "tasks": [1]}], "loose": []}')
    assert out[0]["suggestedBatchId"] == "b-money"


def test_cut_off_clustered_answer_keeps_whole_clusters():
    raw = '{"groups": [{"name": "AI Development", "batch": null, "why": "AI", "tasks": [1, 2]}, {"name": "Chur'
    assert [(s["taskId"], s["suggestedNewBatch"]) for s in run(raw)] == [("t1", "AI Development"), ("t2", "AI Development")]
