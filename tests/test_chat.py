"""Unit tests for Ask Helm Part 3: parsing, sanitization, server-enforced policy gate, models, and routes."""

from fastapi.testclient import TestClient

import api.index as api_mod
from api.chat import (
    build_proposal_copy,
    classify_operations,
    parse_chat_response,
    sanitize_operations,
)
from api.llm import AI_MODELS, resolve_ask_model


def test_parse_chat_response_handles_json_fences_and_plain_text():
    raw = '```json\n{"reply": "Done.", "operations": [{"op": "create_task", "title": "Take out trash"}]}\n```'
    got = parse_chat_response(raw)
    assert got["reply"] == "Done."
    assert len(got["operations"]) == 1

    plain = parse_chat_response("You have 3 tasks left today.")
    assert plain["reply"] == "You have 3 tasks left today."
    assert plain["operations"] == []


def test_sanitize_operations_blocks_calendar_and_unknown_ids():
    items = {"11111111-1111-1111-1111-111111111111": {"id": "11111111-1111-1111-1111-111111111111", "title": "Call Mom"}}
    areas = {"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa": {"id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "name": "Family"}}

    ops = sanitize_operations(
        [
            {"op": "move_calendar_event", "id": "evt1"},
            {"op": "delete_task", "id": "not-mine"},
            {"op": "update_task", "id": "11111111-1111-1111-1111-111111111111", "due_date": "2026-12-23", "due_time": "19:00"},
            {"op": "create_task", "title": "Take out the trash", "due_date": "2026-12-22", "area_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"},
            {"op": "create_task", "title": "   "},
        ],
        items_by_id=items,
        areas_by_id=areas,
        projects_by_id={},
        batches_by_id={},
    )
    assert len(ops) == 2
    assert ops[0]["op"] == "update_task"
    assert ops[0]["patch"] == {"due_date": "2026-12-23", "due_time": "19:00:00"}
    assert ops[1] == {
        "op": "create_task",
        "title": "Take out the trash",
        "due_date": "2026-12-22",
        "area_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    }


def test_policy_gate_enforces_approvals_server_side():
    single_add = [{"op": "create_task", "title": "Buy milk"}]
    single_edit = [{"op": "update_task", "id": "1", "patch": {"due_date": "2026-12-23"}}]
    single_delete = [{"op": "delete_task", "id": "1", "title": "Old task"}]
    multi_edit = [
        {"op": "update_task", "id": "1", "patch": {"due_date": "2026-12-23"}},
        {"op": "update_task", "id": "2", "patch": {"due_date": "2026-12-23"}},
    ]

    assert classify_operations([]) == "none"
    assert classify_operations(single_add, mode="chat") == "auto"
    assert classify_operations(single_edit, mode="chat") == "auto"
    # Deletes ALWAYS require approval, even for 1 item
    assert classify_operations(single_delete, mode="chat") == "delete_task"
    # Multiple edits ALWAYS require approval
    assert classify_operations(multi_edit, mode="chat") == "bulk_update"
    # Replan ALWAYS requires approval, even for 1 item
    assert classify_operations(single_edit, mode="replan") == "replan_day"


def test_replan_proposal_copy_guarantees_calendar_unchanged_notice():
    title, summary = build_proposal_copy(
        "replan_day",
        [{"op": "update_task", "id": "1", "title": "Project update", "patch": {"due_time": "11:00:00"}}],
        items_by_id={"1": {"id": "1", "title": "Project update"}},
        today_iso="2026-12-22",
        llm_summary="Project update at 11:00 AM.",
    )
    assert title == "Apply the new plan?"
    assert "Calendar events stay unchanged." in summary


def test_resolve_ask_model_allowlists_user_choice(monkeypatch):
    monkeypatch.delenv("HELM_MODEL_ASK", raising=False)
    assert resolve_ask_model(None) == "anthropic/claude-sonnet-4.5"
    assert resolve_ask_model("openai/gpt-5") == "openai/gpt-5"
    # Unknown or arbitrary model strings fall back to safe default
    assert resolve_ask_model("evil/untrusted-model") == "anthropic/claude-sonnet-4.5"
    assert len(AI_MODELS) >= 5


def test_chat_routes_mounted_and_require_auth():
    client = TestClient(api_mod.app)
    assert client.get("/api/chat/today").status_code == 401
    assert client.get("/api/chat/models").status_code == 401
    assert client.post("/api/chat/message", json={"text": "hi"}).status_code == 401
    assert client.post("/api/chat/undo", json={"message_id": "00000000-0000-0000-0000-000000000001", "action_index": 0}).status_code == 401
