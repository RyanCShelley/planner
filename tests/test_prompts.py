from api.index import prompt_message, prompt_wanted


def test_morning_without_picks_asks_for_three():
    title, body, url = prompt_message({"kind": "morning", "picks": 0, "picks_done": 0, "open_today": 5})
    assert title == "Pick today's three"
    assert body == "5 tasks on today. What matters most? Pick up to three."
    assert url == "/helm"


def test_morning_with_nothing_planned():
    assert prompt_message({"kind": "morning", "picks": 0, "picks_done": 0, "open_today": 0})[1] == "Nothing planned yet. What matters most? Pick up to three."


def test_morning_with_picks():
    assert prompt_message({"kind": "morning", "picks": 3, "picks_done": 0, "open_today": 6})[0] == "Today's three"


def test_evening_reports_picks_and_links_to_close():
    title, body, url = prompt_message({"kind": "evening", "picks": 3, "picks_done": 2, "open_today": 4})
    assert (title, url) == ("End the day", "/helm?close=1")
    assert body.startswith("2 of 3 of today's three done.")


def test_evening_without_picks():
    assert prompt_message({"kind": "evening", "picks": 0, "picks_done": 0, "open_today": 2})[1] == (
        "See what got done, decide the rest, and set tomorrow's first focus.")


def test_no_morning_or_end_of_day_push_on_weekends():
    # 2026-12-19 is a Saturday, 2026-12-20 a Sunday, 2026-12-21 a Monday.
    assert not prompt_wanted({"kind": "morning", "day": "2026-12-19"})
    assert not prompt_wanted({"kind": "morning", "day": "2026-12-20"})
    assert prompt_wanted({"kind": "morning", "day": "2026-12-21"})
    # End the day is weekdays only too. The Sunday needs check-in went with Celebrate.
    assert not prompt_wanted({"kind": "evening", "day": "2026-12-19"})
    assert prompt_wanted({"kind": "evening", "day": "2026-12-21"})
    assert not prompt_wanted({"kind": "needs", "day": "2026-12-20"})
