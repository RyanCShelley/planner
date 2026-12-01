import asyncio
import io

import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient
from starlette.datastructures import Headers

from api.index import MAX_UPLOAD_BYTES, app, current_token, email_allowed, read_upload


def test_no_allowlist_allows_everyone():
    assert email_allowed("a@b.com", None)
    assert email_allowed("a@b.com", " ")


def test_allowlist_matches_exact_email_and_domain():
    allow = "Ryan@Example.com, @family.org"
    assert email_allowed("ryan@example.com", allow)
    assert email_allowed("kid@family.org", allow)
    assert not email_allowed("other@example.com", allow)
    assert not email_allowed("x@notfamily.org.evil", allow)
    assert not email_allowed(None, allow)


def _upload(data: bytes, ctype: str) -> UploadFile:
    return UploadFile(io.BytesIO(data), filename="f", headers=Headers({"content-type": ctype}))


def test_upload_rejects_wrong_type_and_oversize():
    with pytest.raises(HTTPException) as e:
        asyncio.run(read_upload(_upload(b"x", "text/html"), "audio/"))
    assert e.value.status_code == 415
    with pytest.raises(HTTPException) as e:
        asyncio.run(read_upload(_upload(b"x" * (MAX_UPLOAD_BYTES + 1), "image/jpeg"), "image/"))
    assert e.value.status_code == 413


def test_upload_accepts_expected_and_untyped():
    assert asyncio.run(read_upload(_upload(b"ok", "audio/mp4"), "audio/")) == b"ok"
    assert asyncio.run(read_upload(_upload(b"ok", "application/octet-stream"), "audio/")) == b"ok"


def test_ai_text_is_capped():
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        r = TestClient(app).post("/api/ai/ask", json={"question": "x" * 5000})
        assert r.status_code == 422
        r = TestClient(app).post("/api/ai/chunk", json={"project_title": "p", "text": "x" * 4001})
        assert r.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_reminders_need_the_cron_secret(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", "s3cret")
    client = TestClient(app)
    assert client.get("/api/push/reminders").status_code == 401
    assert client.get("/api/push/reminders", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_profile_refresh_job_needs_the_cron_secret(monkeypatch):
    monkeypatch.setenv("CRON_SECRET", "s3cret")
    client = TestClient(app)
    assert client.get("/api/cron/triage-profiles").status_code == 401
    assert client.get("/api/cron/triage-profiles", headers={"Authorization": "Bearer nope"}).status_code == 401
    # The manual refresh is per user: no token, no call.
    assert client.post("/api/ai/triage-profile/refresh").status_code == 401
