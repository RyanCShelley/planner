import json

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import HTTPException
from fastapi.testclient import TestClient

from api import index
from api.index import app, current_token, send_apple_push

DEVICE = "ab" * 32


@pytest.fixture
def key(monkeypatch):
    private = ec.generate_private_key(ec.SECP256R1())
    pem = private.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    # Vercel's form may keep line breaks as "\n".
    monkeypatch.setenv("APNS_KEY", pem.decode().replace("\n", "\\n"))
    monkeypatch.setenv("APNS_KEY_ID", "KEY123")
    monkeypatch.setenv("APNS_TEAM_ID", "TEAM123")
    index._apns_jwt.cache_clear()
    yield private.public_key()
    index._apns_jwt.cache_clear()


def test_sends_a_signed_alert(key):
    seen = []

    def apple(request):
        seen.append(request)
        return httpx.Response(200)

    assert send_apple_push(DEVICE, "Helm", "Hi", httpx.MockTransport(apple)) is None
    [r] = seen
    assert str(r.url) == f"https://api.push.apple.com/3/device/{DEVICE}"
    assert r.headers["apns-topic"] == "app.holdthehelm.ios"
    token = r.headers["authorization"].removeprefix("bearer ")
    assert jwt.get_unverified_header(token)["kid"] == "KEY123"
    assert jwt.decode(token, key, algorithms=["ES256"])["iss"] == "TEAM123"
    assert json.loads(r.content)["aps"]["alert"] == {"title": "Helm", "body": "Hi"}


def test_a_build_from_xcode_uses_apples_test_service(key):
    def apple(request):
        return httpx.Response(200) if "sandbox" in request.url.host else httpx.Response(400, json={"reason": "BadDeviceToken"})

    assert send_apple_push(DEVICE, "Helm", "Hi", httpx.MockTransport(apple)) is None


def test_other_refusals_are_reported_without_a_second_try(key):
    hosts = []

    def apple(request):
        hosts.append(request.url.host)
        return httpx.Response(403, json={"reason": "InvalidProviderToken"})

    assert send_apple_push(DEVICE, "Helm", "Hi", httpx.MockTransport(apple)) == "InvalidProviderToken"
    assert hosts == ["api.push.apple.com"]


def test_says_when_the_server_has_no_apple_key(monkeypatch):
    monkeypatch.delenv("APNS_KEY", raising=False)
    with pytest.raises(HTTPException) as e:
        send_apple_push(DEVICE, "Helm", "Hi")
    assert e.value.status_code == 503


def test_endpoint_needs_sign_in_and_a_real_token():
    client = TestClient(app)
    assert client.post("/api/push/apple/test", json={"device_token": DEVICE}).status_code == 401
    app.dependency_overrides[current_token] = lambda: "t"
    try:
        assert client.post("/api/push/apple/test", json={"device_token": "../../x"}).status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_only_the_app_may_call_from_another_address():
    client = TestClient(app)
    ask = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"}
    ok = client.options("/api/ai/ask", headers={"Origin": "capacitor://localhost", **ask})
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == "capacitor://localhost"
    other = client.options("/api/ai/ask", headers={"Origin": "https://example.com", **ask})
    assert "access-control-allow-origin" not in other.headers
