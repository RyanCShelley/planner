from api.index import reminder_body


def test_body_names_the_goal_when_linked():
    assert reminder_body({"title": "Call Mom", "goal_title": "Stay close to family"}) == "Call Mom · toward Stay close to family"


def test_body_is_the_title_without_a_goal():
    assert reminder_body({"title": "Call Mom", "goal_title": None}) == "Call Mom"
    assert reminder_body({"title": "Call Mom"}) == "Call Mom"


def test_body_fits_a_notification():
    assert len(reminder_body({"title": "x" * 150, "goal_title": "y" * 150})) == 200
