"""Sunday notebook: the model's plain transcription becomes safe entry HTML."""

from api.index import ink_text_to_html


def test_ink_text_nests_lists_and_keeps_checkboxes():
    raw = (
        "TITLE: Romans 12:1-2: a living sacrifice\n"
        "## Romans 12:1-2 - Pastor Mike(?)\n"
        "1. Present your bodies -> worship is **embodied**\n"
        "  - my schedule shows what I worship\n"
        "2. Don't be conformed\n"
        "\n"
        "[ ] Talk with Sarah about Sabbath rhythm\n"
    )
    title, body = ink_text_to_html(raw)
    assert title == "Romans 12:1-2: a living sacrifice"
    assert body == (
        "<h3>Romans 12:1-2 - Pastor Mike(?)</h3>"
        "<ol><li><p>Present your bodies -&gt; worship is <strong>embodied</strong></p>"
        "<ul><li><p>my schedule shows what I worship</p></li></ul></li>"
        "<li><p>Don't be conformed</p></li></ol>"
        "<p>☐ Talk with Sarah about Sabbath rhythm</p>"
    )


def test_ink_text_escapes_markup():
    _, body = ink_text_to_html("<img src=x onerror=alert(1)>\n- <b>hi</b>")
    assert "<img" not in body and "<b>" not in body and "&lt;img" in body
    assert ink_text_to_html("")[1] == ""
