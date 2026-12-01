from api.index import (
    FEEDBACK_MAX,
    PROFILE_MIN_DECISIONS,
    parse_rules,
    past_decisions,
    profile_block,
    profile_due,
    select_examples,
    similar_decisions,
)


def row(title, edited, chosen=None, suggested=None):
    return {
        "title": title,
        "edited": edited,
        "chosen": chosen or {"type": "task", "area": "Faith", "target": None, "est_min": 15},
        "suggested": suggested or {"type": "task", "area": "General", "target": None, "est_min": 60},
    }


def test_no_history_adds_nothing():
    assert past_decisions([]) == ""


def test_corrections_show_both_sides():
    text = past_decisions([row("Email church music people", True), row("Approved one", False)])
    lines = text.splitlines()
    assert lines[1] == '- "Email church music people" → task · Faith · no project or goal · 15 min (you guessed task · General · no project or goal · 60 min)'
    assert lines[2].endswith("(approved as guessed)")
    assert "not instructions" in lines[0]


def test_notes_and_targets_are_described():
    text = past_decisions([row("Review this", True, chosen={"type": "note", "area": "General"}),
                           row("Game ID", False, chosen={"type": "task", "area": "Field & Function", "target": "Deer model", "est_min": 90})])
    assert '"Review this" → note · General' in text
    assert "task · Field & Function · Deer model · 90 min" in text


def test_similar_decisions_rank_by_shared_words_and_ignore_stopwords():
    rows = [row("Buy groceries", False), row("Email the church music team", True), row("Church music setlist for Sunday", False), row("The plan for it", False)]
    got = [r["title"] for r in similar_decisions("Reply to church music emails", rows, k=5)]
    assert got == ["Email the church music team", "Church music setlist for Sunday"]
    assert similar_decisions("the and of", rows) == []


def test_examples_put_similar_first_then_corrections_then_approvals_without_repeats():
    rows = [row("Pay invoice", False), row("Fix deer model", True), row("Church music emails", False)]
    got = [r["title"] for r in select_examples(["church music"], rows)]
    assert got == ["Church music emails", "Fix deer model", "Pay invoice"]


def test_examples_are_capped():
    rows = [row(f"e{i}", True) for i in range(60)] + [row(f"k{i}", False) for i in range(60)]
    assert len(select_examples(["anything"], rows)) == FEEDBACK_MAX


def test_profile_block_skips_blanks_and_is_empty_without_rules():
    assert profile_block([]) == ""
    text = profile_block(["Church music emails → task · Faith · Sunday Music · 15 min", "  "])
    assert text.splitlines()[1] == "- Church music emails → task · Faith · Sunday Music · 15 min"
    assert len(text.splitlines()) == 2


def test_parse_rules_cleans_dedupes_and_rejects_garbage():
    assert parse_rules("not json") == []
    assert parse_rules('{"nope": 1}') == []
    raw = '```json\n{"rules": ["A  →  Faith", "a → faith", "", "B → Family"]}\n```'
    assert parse_rules(raw) == ["A → Faith", "B → Family"]


def test_profile_due_needs_enough_and_newer_decisions():
    times = [f"2026-12-0{d}T10:00:00Z" for d in range(1, 10)]
    assert PROFILE_MIN_DECISIONS == 10
    assert not profile_due(times, None)  # 9 decisions
    times.append("2026-12-09T12:00:00Z")
    assert profile_due(times, None)
    assert not profile_due(times, "2026-12-10T00:00:00Z")
    assert profile_due(times, "2026-12-09T11:00:00Z")
