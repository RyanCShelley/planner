"""Every request goes through FastAPI's ASGI telemetry. A dependency bump there (opentelemetry-api 1.46.0)
once turned every API call, including marking a task done, into a 500. Requests must reach the route."""
from fastapi.testclient import TestClient

from api.index import app


def test_mark_done_reaches_the_route():
    # No sign-in: the route's own auth answers 401, not a crash in the middleware.
    assert TestClient(app).post("/api/items/00000000-0000-0000-0000-000000000000/complete").status_code == 401


def test_health_answers():
    r = TestClient(app).get("/api/health")
    assert r.status_code == 200 and r.json()["ok"] is True
