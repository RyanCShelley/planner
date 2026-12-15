"""Phase 5: About me drafts, coaching commitments, and approved About me in every AI call."""

from api.index import MCP_TOOLS, about_block, entry_text, guidance_block, parse_about, parse_commitments


def test_parse_about_keeps_wanted_sections_once():
    raw = '{"sections": [{"section": "who", "body": "Agency owner."}, {"section": "who", "body": "dup"},' \
          ' {"section": "lately", "body": "Small steps."}, {"section": "bogus", "body": "x"}, {"section": "work", "body": "  "}]}'
    assert parse_about(raw, {"who", "work"}) == [{"section": "who", "body": "Agency owner."}]
    assert parse_about("not json", {"who"}) == []


def test_parse_commitments_cleans_when_and_dupes():
    raw = '```json\n{"commitments": [{"title": "Block the first focus hour", "when": "week"},' \
          ' {"title": "block the first focus hour", "when": "today"}, {"title": "Tell the team", "when": "someday"}, {"title": ""}]}\n```'
    assert parse_commitments(raw) == [
        {"title": "Block the first focus hour", "when": "week"},
        {"title": "Tell the team", "when": None},
    ]
    assert parse_commitments("[]") == []


def test_entry_text_joins_answers_and_body():
    note = {"fields": [{"q": "What stuck out?", "a": "Lamp to my feet"}, {"q": "Prayer", "a": " "}], "body": "<p>More</p>"}
    assert entry_text(note) == "What stuck out?: Lamp to my feet\nMore"


def test_only_approved_enabled_sections_go_to_the_ai_in_order():
    rows = [
        {"kind": "about", "section": "work", "body": "Ends at 4.", "enabled": True},
        {"kind": "about", "section": "who", "body": "Agency owner.", "enabled": True},
        {"kind": "about", "section": "lately", "body": "Hidden", "enabled": False},
        {"kind": "about", "section": "matters", "body": "", "enabled": True},
        {"kind": "instructions", "body": "Be direct.", "enabled": True},
    ]
    block = about_block(rows)
    assert block.index("Who I am") < block.index("How I work") and "Hidden" not in block and "What matters" not in block
    g = guidance_block(rows)
    assert g.index("Agency owner.") < g.index("Be direct.")
    assert about_block([]) == ""


def test_mcp_has_get_about_me():
    assert "get_about_me" in MCP_TOOLS
