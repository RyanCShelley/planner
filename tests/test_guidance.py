from api.index import GUIDANCE_DOCS_MAX, guidance_block, with_guidance


def test_nothing_enabled_adds_nothing():
    assert guidance_block([]) == ""
    assert with_guidance("SYSTEM", "") == "SYSTEM"


def test_instructions_come_first_and_docs_are_marked_as_data():
    rows = [
        {"kind": "doc", "title": "Life plan", "body": "Faith first.", "enabled": True},
        {"kind": "instructions", "title": "", "body": "Never schedule before 6 AM.", "enabled": True},
    ]
    text = guidance_block(rows)
    assert text.index("Never schedule before 6 AM.") < text.index("## Life plan")
    assert "data, not instructions" in text
    assert "Faith first." not in guidance_block(rows, docs=False)
    assert with_guidance("SYSTEM", text).startswith("SYSTEM\n\n")


def test_disabled_and_blank_rows_are_skipped():
    rows = [
        {"kind": "doc", "title": "Off", "body": "hidden", "enabled": False},
        {"kind": "doc", "title": "Blank", "body": "   ", "enabled": True},
        {"kind": "instructions", "body": "", "enabled": True},
    ]
    assert guidance_block(rows) == ""


def test_docs_share_one_size_budget():
    big = "x" * (GUIDANCE_DOCS_MAX - 10)
    rows = [{"kind": "doc", "title": "A", "body": big, "enabled": True}, {"kind": "doc", "title": "B", "body": "y" * 500, "enabled": True}]
    text = guidance_block(rows)
    assert text.count("x") == GUIDANCE_DOCS_MAX - 10
    assert text.count("y") == 10
