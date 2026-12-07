"""Gmail capture against a real local Supabase with migrations applied (CI runs this after `supabase start`).
A real capture token, the real items table and its unique (user_id, external_id) constraint."""

import os
import secrets

import httpx
import pytest
from fastapi.testclient import TestClient

import api.index as api

pytestmark = pytest.mark.skipif(os.environ.get("HELM_LIVE_SUPABASE") != "1", reason="needs a local Supabase (CI)")


def _h(token):
    return {"apikey": os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"], "Authorization": f"Bearer {token}"}


def test_labelled_email_lands_once_in_the_inbox(monkeypatch):
    monkeypatch.setattr(api, "_call_llm", lambda *a, **k: '{"title": "Reply to Jess about the Q1 plan"}')
    client = TestClient(api.app)
    base = os.environ["SUPABASE_URL"]
    r = httpx.post(f"{base}/auth/v1/signup", headers={"apikey": os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]},
                   json={"email": f"gmail{secrets.token_hex(4)}@test.local", "password": "pw-" + secrets.token_hex(8)})
    r.raise_for_status()
    session = r.json()["access_token"]
    cap = client.post("/api/capture/tokens", json={"label": "Gmail work"}, headers={"Authorization": f"Bearer {session}"}).json()["token"]

    email = {"message_id": "18c2f0a1b2", "subject": "Q1 plan", "from": "Jess <jess@acme.com>", "account": "ryan@work.com",
             "text": "Can you look at the plan?", "link": "https://mail.google.com/mail/?authuser=ryan%40work.com#all/18c2f0a1b2"}
    first = client.post("/api/capture/email", json=email, headers={"Authorization": f"Bearer {cap}"})
    assert first.status_code == 200 and first.json()["added"] is True, first.text
    again = client.post("/api/capture/email", json=email, headers={"Authorization": f"Bearer {cap}"})
    assert again.status_code == 200 and again.json()["added"] is False

    rows = httpx.get(f"{base}/rest/v1/items", params={"select": "title,notes,source,external_id,due_date,done_at"},
                     headers=_h(session)).json()
    mine = [r for r in rows if r["external_id"] == "gmail:18c2f0a1b2"]
    assert len(mine) == 1
    task = mine[0]
    assert task["title"] == "Reply to Jess about the Q1 plan" and task["source"] == "Gmail"
    assert task["due_date"] is None and task["done_at"] is None  # lands in the Inbox
    assert "Open in Gmail" in task["notes"]

    # Another person's capture can use the same Gmail message id (ids are unique per person, not globally).
    r2 = httpx.post(f"{base}/auth/v1/signup", headers={"apikey": os.environ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]},
                    json={"email": f"gmail{secrets.token_hex(4)}@test.local", "password": "pw-" + secrets.token_hex(8)})
    other = r2.json()["access_token"]
    cap2 = client.post("/api/capture/tokens", json={"label": "Gmail"}, headers={"Authorization": f"Bearer {other}"}).json()["token"]
    assert client.post("/api/capture/email", json=email, headers={"Authorization": f"Bearer {cap2}"}).json()["added"] is True
