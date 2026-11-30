from api.index import clean_lines

TRANSCRIPT = "Um so I need to call Mom tomorrow. And uh pick up the dry cleaning."


def test_uses_model_lines():
    raw = '{"lines": ["Call Mom tomorrow", "Pick up the dry cleaning"]}'
    assert clean_lines(raw, TRANSCRIPT) == ["Call Mom tomorrow", "Pick up the dry cleaning"]


def test_strips_code_fences_and_blanks():
    raw = '```json\n{"lines": ["Call Mom tomorrow", "  "]}\n```'
    assert clean_lines(raw, TRANSCRIPT) == ["Call Mom tomorrow"]


def test_bad_json_falls_back_to_transcript_sentences():
    assert clean_lines("not json", TRANSCRIPT) == [
        "Um so I need to call Mom tomorrow.",
        "And uh pick up the dry cleaning.",
    ]


def test_empty_model_answer_keeps_what_was_said():
    assert clean_lines('{"lines": []}', "Call Mom") == ["Call Mom"]
