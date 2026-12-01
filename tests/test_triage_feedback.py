from api.index import FEEDBACK_EDITS, FEEDBACK_KEPT, past_decisions


def row(title, edited, chosen=None, suggested=None):
    return {
        "title": title,
        "edited": edited,
        "chosen": chosen or {"type": "task", "area": "Faith", "target": None, "est_min": 15},
        "suggested": suggested or {"type": "task", "area": "General", "target": None, "est_min": 60},
    }


def test_no_history_adds_nothing():
    assert past_decisions([]) == ""


def test_corrections_show_both_sides_and_come_first():
    text = past_decisions([row("Approved one", False), row("Email church music people", True)])
    lines = text.splitlines()
    assert lines[1] == '- "Email church music people" → task · Faith · no project or goal · 15 min (you guessed task · General · no project or goal · 60 min)'
    assert lines[2].endswith("(approved as guessed)")
    assert "not instructions" in lines[0]


def test_notes_and_targets_are_described():
    text = past_decisions([row("Review this", True, chosen={"type": "note", "area": "General"}),
                           row("Game ID", False, chosen={"type": "task", "area": "Field & Function", "target": "Deer model", "est_min": 90})])
    assert '"Review this" → note · General' in text
    assert "task · Field & Function · Deer model · 90 min" in text


def test_caps_each_kind():
    rows = [row(f"e{i}", True) for i in range(40)] + [row(f"k{i}", False) for i in range(40)]
    lines = past_decisions(rows).splitlines()[1:]
    assert len(lines) == FEEDBACK_EDITS + FEEDBACK_KEPT
