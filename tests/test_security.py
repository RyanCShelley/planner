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


def test_health_lists_no_configuration(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "x")
    assert TestClient(app).get("/api/health").json() == {"ok": True}


def test_api_sends_security_headers():
    r = TestClient(app).get("/api/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "frame-ancestors 'none'" in r.headers["content-security-policy"]
    assert r.headers["cache-control"] == "no-store"


def test_capture_tokens_are_random_and_only_hashes_are_kept():
    from api.index import CAPTURE_TOKEN_PREFIX, hash_capture_token, new_capture_token

    a, ha = new_capture_token()
    b, hb = new_capture_token()
    assert a != b and a.startswith(CAPTURE_TOKEN_PREFIX) and len(a) > 40
    assert ha == hash_capture_token(a) and len(ha) == 64 and a not in ha


def test_bad_capture_token_is_refused_before_any_lookup(monkeypatch):
    from api.index import capture_token_user

    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    with pytest.raises(HTTPException) as e:
        capture_token_user("not-a-helm-token")
    assert e.value.status_code == 401


def _guard_answer(monkeypatch, answer):
    import api.index as api

    class Resp:
        is_success = True

        def json(self):
            return answer

    class Client:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def post(self, path, json):
            assert path == "/rpc/ai_call_allowed" and json == {"max_per_minute": api.AI_CALLS_PER_MINUTE}
            return Resp()

    monkeypatch.setattr(api, "rest", lambda token: Client())


def test_ai_loop_guard_refuses_a_burst(monkeypatch):
    _guard_answer(monkeypatch, False)
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        r = TestClient(app).post("/api/ai/clean-dictation", json={"text": "hello"})
        assert r.status_code == 429
    finally:
        app.dependency_overrides.clear()


def test_ai_loop_guard_fails_open_when_the_database_is_unreachable(monkeypatch):
    import api.index as api

    def broken(token):
        raise RuntimeError("no database")

    monkeypatch.setattr(api, "rest", broken)
    assert api.ai_token("t") == "t"


def test_google_tokens_are_read_server_side_for_the_signed_in_user_only(monkeypatch):
    import api.index as api

    seen = {}

    class Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return [{"id": "i1", "user_id": "u1", "access_token": "at", "expires_at": "2999-01-01T00:00:00Z",
                     "scope": "https://www.googleapis.com/auth/calendar.events"}]

    class Client:
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def get(self, path, params):
            seen.update(path=path, params=params)
            return Resp()

    monkeypatch.setattr(api, "verify_claims", lambda token: {"sub": "u1"})
    monkeypatch.setattr(api, "service_rest", lambda why="": Client())
    access, integ = api._google_session("user-jwt")
    assert access == "at" and integ["id"] == "i1"
    assert seen["path"] == "/user_integrations" and seen["params"]["user_id"] == "eq.u1"


def test_calendar_needs_server_credentials(monkeypatch):
    import api.index as api

    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    with pytest.raises(HTTPException) as e:
        api.service_rest("Google Calendar is missing server credentials")
    assert e.value.status_code == 503
