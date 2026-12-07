"""Gmail capture: one labelled email = one Inbox task, linked back to Gmail, never added twice."""

import json

from fastapi.testclient import TestClient

import api.index as api

USER = "00000000-0000-0000-0000-0000000000a0"
client = TestClient(api.app)
EMAIL = {"message_id": "18c2f0a1b2", "subject": "Invoice #42 overdue", "from": "Jess <jess@acme.com>",
         "account": "ryan@example.com", "text": "Hi Ryan,\nCan you pay invoice 42 by Friday?\n\nThanks <3",
         "link": "https://mail.google.com/mail/?authuser=ryan%40example.com#all/18c2f0a1b2"}


class Resp:
    def __init__(self, data, status=200):
        self._data, self.status_code, self.is_success, self.text = data, status, status < 400, json.dumps(data)

    def json(self):
        return self._data

    def raise_for_status(self):
        if not self.is_success:
            raise RuntimeError(self.status_code)


class FakeDB:
    def __init__(self, existing=None):
        self.existing, self.inserted = existing or [], []

    def __call__(self, *_a, **_k):
        return self

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def get(self, path, params=None):
        if path == "/items":
            assert params["user_id"] == f"eq.{USER}" and params["external_id"] == "eq.gmail:18c2f0a1b2"
            return Resp(self.existing)
        return Resp([])  # guidance

    def post(self, path, json=None, params=None, headers=None):
        assert path == "/items" and params["on_conflict"] == "user_id,external_id"
        self.inserted.append(json)
        return Resp([{"id": "i1", "title": json["title"]}])


def setup(monkeypatch, db, llm=None):
    monkeypatch.setattr(api, "service_rest", db)
    monkeypatch.setattr(api, "capture_token_user", lambda token: USER)
    monkeypatch.setattr(api, "_call_llm", llm or (lambda *a, **k: '{"title": "Pay Jess invoice 42 by Friday"}'))


def post(body=EMAIL):
    return client.post("/api/capture/email", json=body, headers={"Authorization": "Bearer helm_cap_x"})


def test_email_becomes_one_task_with_a_link_back(monkeypatch):
    db = FakeDB()
    setup(monkeypatch, db)
    r = post()
    assert r.status_code == 200 and r.json() == {"added": True, "message": "Added to Helm: Pay Jess invoice 42 by Friday",
                                                  "title": "Pay Jess invoice 42 by Friday"}
    row = db.inserted[0]
    assert row["user_id"] == USER and row["source"] == "Gmail" and row["external_id"] == "gmail:18c2f0a1b2"
    assert '<a href="https://mail.google.com/mail/?authuser=ryan%40example.com#all/18c2f0a1b2"' in row["notes"]
    assert "<p>From: Jess &lt;jess@acme.com&gt;</p>" in row["notes"]
    assert "<p>Hi Ryan, Can you pay invoice 42 by Friday?</p><p>Thanks &lt;3</p>" in row["notes"]


def test_same_email_twice_is_not_added_again(monkeypatch):
    db = FakeDB(existing=[{"id": "i1", "title": "Pay Jess invoice 42 by Friday"}])
    setup(monkeypatch, db, llm=lambda *a, **k: (_ for _ in ()).throw(AssertionError("no AI call for a repeat")))
    r = post()
    assert r.status_code == 200 and r.json()["added"] is False and db.inserted == []


def test_subject_is_the_title_when_ai_fails(monkeypatch):
    db = FakeDB()
    def boom(*a, **k):
        raise RuntimeError("gateway down")
    setup(monkeypatch, db, llm=boom)
    assert post().json()["title"] == "Email: Invoice #42 overdue"


def test_only_gmail_links_are_kept(monkeypatch):
    db = FakeDB()
    setup(monkeypatch, db)
    post({**EMAIL, "link": "javascript:alert(1)"})
    post({**EMAIL, "link": "https://evil.example/mail.google.com"})
    assert all("<a " not in row["notes"] for row in db.inserted)


def test_needs_a_capture_token():
    assert client.post("/api/capture/email", json=EMAIL).status_code == 401


def test_script_points_at_the_email_endpoint():
    import subprocess
    out = subprocess.run(["node", "--experimental-strip-types", "-e",
                          "import('./lib/gmail-script.ts').then(m => process.stdout.write(m.gmailScript('https://helm.test/api/capture/email', 'helm_cap_abc')))"],
                         capture_output=True, text=True, check=True).stdout
    assert "const HELM_URL = 'https://helm.test/api/capture/email';" in out and "'helm_cap_abc'" in out
    assert "everyMinutes(5)" in out and "message_id: msg.getId()" in out
