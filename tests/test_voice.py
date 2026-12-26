"""Voice capture: recordings are named by what they are, a second service takes over, and failures say why."""

import base64

import httpx
import pytest
from fastapi.testclient import TestClient

import api.index as index
from api.index import MAX_UPLOAD_BYTES, ai_token, app, audio_kind

WEBM = b"\x1a\x45\xdf\xa3" + b"\x01" * 60
MP4 = b"\x00\x00\x00\x1cftypiso5" + b"\x01" * 60  # how iPhone Safari's recordings start
OPENAI = "https://api.openai.com/v1/audio/transcriptions"
GATEWAY = "https://ai-gateway.vercel.sh/v4/ai/transcription-model"


@pytest.fixture
def send(monkeypatch):
    """send(audio, name, type, answers) posts a recording; returns (response, the calls Helm made)."""
    for key in ("OPENAI_API_KEY", "AI_GATEWAY_API_KEY", "HELM_MODEL_TRANSCRIBE"):
        monkeypatch.delenv(key, raising=False)
    app.dependency_overrides[ai_token] = lambda: "t"

    def go(audio=MP4, name="capture.webm", ctype="audio/webm", openai=None, gateway=None):
        calls = []

        def post(url, **kw):
            calls.append((url, kw))
            answer = {OPENAI: openai, GATEWAY: gateway}[url]
            if isinstance(answer, Exception):
                raise answer
            status, body = answer
            return httpx.Response(status, json=body, request=httpx.Request("POST", url))

        monkeypatch.setattr(index.httpx, "post", post)
        if openai:
            monkeypatch.setenv("OPENAI_API_KEY", "sk-test")
        if gateway:
            monkeypatch.setenv("AI_GATEWAY_API_KEY", "gw-test")
        return TestClient(app).post("/api/ai/transcribe", files={"file": (name, audio, ctype)}), calls

    yield go
    app.dependency_overrides.clear()


def test_the_first_bytes_say_what_a_recording_is():
    assert audio_kind(WEBM) == ("capture.webm", "audio/webm")
    assert audio_kind(MP4) == ("capture.m4a", "audio/mp4")
    assert audio_kind(b"OggS" + b"\0" * 20) == ("capture.ogg", "audio/ogg")
    assert audio_kind(b"RIFF\x24\0\0\0WAVEfmt ") == ("capture.wav", "audio/wav")
    assert audio_kind(b"ID3\x04" + b"\0" * 20) == ("capture.mp3", "audio/mpeg")
    assert audio_kind(b"\xff\xfb\x90\x64") == ("capture.mp3", "audio/mpeg")
    for junk in (b"", b"x", b"RIFF\0\0\0\0AVI ", b"<html>", b"\xff\xd8\xff\xe0"):
        assert audio_kind(junk) is None


def test_an_iphone_recording_called_webm_is_sent_as_mp4(send):
    r, [(url, kw)] = send(MP4, "capture.webm", "audio/webm", openai=(200, {"text": " Call Sam. "}))
    assert r.json() == {"text": "Call Sam."}
    assert url == OPENAI
    assert kw["files"]["file"] == ("capture.m4a", MP4, "audio/mp4")


def test_a_wrongly_labelled_type_is_not_refused(send):
    r, _ = send(MP4, "capture", "video/mp4", openai=(200, {"text": "Hello"}))
    assert r.status_code == 200


def test_the_gateway_takes_over_without_an_openai_key(send):
    r, [(url, kw)] = send(MP4, gateway=(200, {"text": "Call Sam.", "segments": []}))
    assert r.json() == {"text": "Call Sam."}
    assert url == GATEWAY
    assert kw["headers"]["ai-model-id"] == "openai/gpt-transcribe"
    assert kw["headers"]["ai-transcription-model-specification-version"] == "4"
    assert kw["json"]["mediaType"] == "audio/mp4"
    assert base64.b64decode(kw["json"]["audio"]) == MP4


@pytest.mark.parametrize("broken", [(401, {}), (429, {}), (500, {}), (200, {"nope": 1}), httpx.ConnectTimeout("slow")])
def test_the_gateway_takes_over_when_openai_fails(send, broken):
    r, calls = send(WEBM, openai=broken, gateway=(200, {"text": "Hello"}))
    assert r.json() == {"text": "Hello"}
    assert [url for url, _ in calls] == [OPENAI, GATEWAY]


@pytest.mark.parametrize(("openai", "gateway", "status", "code"), [
    (None, None, 503, "not_set_up"),
    ((401, {}), None, 503, "not_set_up"),
    ((401, {}), (402, {}), 503, "not_set_up"),
    ((400, {}), None, 415, "unreadable"),
    ((401, {}), (400, {}), 415, "unreadable"),
    ((500, {}), (400, {}), 502, "service_down"),
    (httpx.ReadTimeout("slow"), None, 502, "service_down"),
])
def test_each_failure_has_its_own_reason(send, openai, gateway, status, code):
    r, _ = send(WEBM, openai=openai, gateway=gateway)
    assert r.status_code == status
    assert r.json()["detail"]["code"] == code


def test_something_that_is_not_audio_never_reaches_the_service(send):
    r, calls = send(b"<html>", openai=(200, {"text": "x"}))
    assert (r.status_code, r.json()["detail"]["code"], calls) == (415, "unreadable", [])


def test_a_recording_over_the_limit_says_so(send):
    r, calls = send(MP4 + b"\0" * MAX_UPLOAD_BYTES, openai=(200, {"text": "x"}))
    assert (r.status_code, r.json()["detail"]["code"], calls) == (413, "too_long", [])


def test_silence_is_an_empty_text_not_an_error(send):
    r, _ = send(MP4, openai=(200, {"text": ""}))
    assert r.json() == {"text": ""}
