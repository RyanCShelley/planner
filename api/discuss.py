"""Part 7A (G2): Discuss — saved back-and-forth conversations per topic."""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import Any, Callable

import httpx
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, Field

from api.llm import call_llm_messages

logger = logging.getLogger("helm.discuss")

UUID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")

DISCUSS_SYSTEM = (
    "You are Helm, Ryan's calm, practical personal planning companion. "
    "You are in a saved topic conversation that Ryan will return to over days or weeks. "
    "Stay focused on the topic, remember the thread history, and give concise, thoughtful, concrete replies "
    "(usually 2–5 sentences or a short bullet list). Never invent facts or pretend you changed tasks unless asked elsewhere."
)


class CreateTopicPayload(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    project_id: str | None = None
    area_id: str | None = None


class UpdateTopicPayload(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=140)
    project_id: str | None = None
    area_id: str | None = None


class SendDiscussMessagePayload(BaseModel):
    body: str = Field(min_length=1, max_length=6000)


def _check_uuid(val: str, field: str) -> str:
    clean = (val or "").strip()
    if not UUID_RE.fullmatch(clean):
        raise HTTPException(400, f"Invalid {field}.")
    return clean


def _snippet(text: str, limit: int = 120) -> str:
    one_line = re.sub(r"\s+", " ", (text or "").strip())
    if len(one_line) <= limit:
        return one_line
    return one_line[: limit - 1].rstrip() + "…"


def _preferred_model(c: httpx.Client) -> str | None:
    try:
        r = c.get("/user_settings", params={"select": "ai_model", "limit": "1"})
        if r.is_success and r.json():
            return r.json()[0].get("ai_model") or None
    except Exception:
        return None
    return None


def _load_topic_context(c: httpx.Client, topic: dict[str, Any]) -> str:
    parts = [f"Topic: {topic.get('title', '')}"]
    pid = topic.get("project_id")
    if pid:
        r = c.get("/projects", params={"id": f"eq.{pid}", "select": "title,status,finish_date"})
        if r.is_success and r.json():
            proj = r.json()[0]
            parts.append(f"Linked project: {proj.get('title')} (status: {proj.get('status')}, finish: {proj.get('finish_date') or 'unset'})")
        gr = c.get("/goals", params={"project_id": f"eq.{pid}", "select": "goal", "limit": "1"})
        if gr.is_success and gr.json():
            parts.append(f"Project goal: {gr.json()[0].get('goal')}")
        ir = c.get(
            "/items",
            params={
                "project_id": f"eq.{pid}",
                "done_at": "is.null",
                "select": "title,chunk,maybe,due_date",
                "limit": "25",
            },
        )
        if ir.is_success and ir.json():
            lines = [
                f"- {i['title']}"
                + (f" [{i['chunk']}]" if i.get("chunk") else "")
                + (" (maybe)" if i.get("maybe") else "")
                + (f" due {i['due_date']}" if i.get("due_date") else "")
                for i in ir.json()
            ]
            parts.append("Open project items:\n" + "\n".join(lines))
    aid = topic.get("area_id")
    if aid:
        ar = c.get("/areas", params={"id": f"eq.{aid}", "select": "name", "limit": "1"})
        if ar.is_success and ar.json():
            parts.append(f"Linked area: {ar.json()[0].get('name')}")
    return "\n".join(parts)


def register_discuss_routes(
    app: FastAPI,
    *,
    ai_token_dep: Callable[..., str],
    current_token_dep: Callable[..., str],
    rest_fn: Callable[[str], Any],
    user_guidance_fn: Callable[[httpx.Client], str],
) -> None:
    @app.get("/api/discuss/topics")
    def list_discuss_topics(token: str = Depends(current_token_dep)) -> dict[str, Any]:
        with rest_fn(token) as c:
            r = c.get(
                "/discuss_topics",
                params={
                    "select": "id,title,summary,project_id,area_id,created_at,updated_at",
                    "order": "updated_at.desc",
                    "limit": "100",
                },
            )
            if not r.is_success:
                raise HTTPException(502, "Couldn't load discussion topics.")
            return {"topics": r.json()}

    @app.post("/api/discuss/topics")
    def create_discuss_topic(payload: CreateTopicPayload, token: str = Depends(current_token_dep)) -> dict[str, Any]:
        title = payload.title.strip()
        if not title:
            raise HTTPException(400, "Topic title can't be empty.")
        row: dict[str, Any] = {"title": title[:140], "summary": ""}
        if payload.project_id:
            row["project_id"] = _check_uuid(payload.project_id, "project_id")
        if payload.area_id:
            row["area_id"] = _check_uuid(payload.area_id, "area_id")
        with rest_fn(token) as c:
            r = c.post(
                "/discuss_topics",
                params={"select": "id,title,summary,project_id,area_id,created_at,updated_at"},
                json=row,
            )
            if not r.is_success or not r.json():
                raise HTTPException(502, "Couldn't create discussion topic.")
            return {"topic": r.json()[0]}

    @app.get("/api/discuss/topics/{topic_id}")
    def get_discuss_topic(topic_id: str, token: str = Depends(current_token_dep)) -> dict[str, Any]:
        tid = _check_uuid(topic_id, "topic_id")
        with rest_fn(token) as c:
            tr = c.get(
                "/discuss_topics",
                params={"id": f"eq.{tid}", "select": "id,title,summary,project_id,area_id,created_at,updated_at"},
            )
            if not tr.is_success or not tr.json():
                raise HTTPException(404, "Topic not found.")
            mr = c.get(
                "/discuss_messages",
                params={"topic_id": f"eq.{tid}", "select": "id,topic_id,role,body,created_at", "order": "created_at.asc", "limit": "200"},
            )
            if not mr.is_success:
                raise HTTPException(502, "Couldn't load topic messages.")
            return {"topic": tr.json()[0], "messages": mr.json()}

    @app.patch("/api/discuss/topics/{topic_id}")
    def update_discuss_topic(topic_id: str, payload: UpdateTopicPayload, token: str = Depends(current_token_dep)) -> dict[str, Any]:
        tid = _check_uuid(topic_id, "topic_id")
        patch: dict[str, Any] = {}
        if payload.title is not None:
            clean = payload.title.strip()
            if not clean:
                raise HTTPException(400, "Topic title can't be empty.")
            patch["title"] = clean[:140]
        if "project_id" in payload.model_fields_set:
            patch["project_id"] = _check_uuid(payload.project_id, "project_id") if payload.project_id else None
        if "area_id" in payload.model_fields_set:
            patch["area_id"] = _check_uuid(payload.area_id, "area_id") if payload.area_id else None
        if not patch:
            raise HTTPException(400, "Nothing to update.")
        with rest_fn(token) as c:
            r = c.patch(
                "/discuss_topics",
                params={"id": f"eq.{tid}", "select": "id,title,summary,project_id,area_id,created_at,updated_at"},
                json=patch,
            )
            if not r.is_success or not r.json():
                raise HTTPException(404, "Topic not found.")
            return {"topic": r.json()[0]}

    @app.delete("/api/discuss/topics/{topic_id}")
    def delete_discuss_topic(topic_id: str, token: str = Depends(current_token_dep)) -> dict[str, Any]:
        tid = _check_uuid(topic_id, "topic_id")
        with rest_fn(token) as c:
            r = c.delete("/discuss_topics", params={"id": f"eq.{tid}"})
            if not r.is_success:
                raise HTTPException(502, "Couldn't delete topic.")
            return {"deleted": tid}

    @app.post("/api/discuss/topics/{topic_id}/messages")
    def send_discuss_message(
        topic_id: str,
        payload: SendDiscussMessagePayload,
        token: str = Depends(ai_token_dep),
    ) -> dict[str, Any]:
        tid = _check_uuid(topic_id, "topic_id")
        text = payload.body.strip()
        if not text:
            raise HTTPException(400, "Message can't be empty.")

        with rest_fn(token) as c:
            tr = c.get(
                "/discuss_topics",
                params={"id": f"eq.{tid}", "select": "id,title,summary,project_id,area_id,created_at,updated_at"},
            )
            if not tr.is_success or not tr.json():
                raise HTTPException(404, "Topic not found.")
            topic = tr.json()[0]

            history_resp = c.get(
                "/discuss_messages",
                params={"topic_id": f"eq.{tid}", "select": "role,body", "order": "created_at.asc", "limit": "40"},
            )
            history = history_resp.json() if history_resp.is_success else []

            ur = c.post(
                "/discuss_messages",
                params={"select": "id,topic_id,role,body,created_at"},
                json={"topic_id": tid, "role": "user", "body": text},
            )
            if not ur.is_success or not ur.json():
                raise HTTPException(502, "Couldn't save your message.")
            user_msg = ur.json()[0]

            topic_ctx = _load_topic_context(c, topic)
            guidance = user_guidance_fn(c)
            preferred = _preferred_model(c)

            system = DISCUSS_SYSTEM
            if guidance:
                system = f"{system}\n\n{guidance}"
            system = f"{system}\n\n{topic_ctx}"

            messages: list[dict[str, str]] = [
                {"role": m["role"], "content": m["body"]} for m in history[-24:] if m.get("role") in ("user", "assistant")
            ]
            messages.append({"role": "user", "content": text})

            reply_text = ""
            try:
                reply_text = call_llm_messages("ask", system=system, messages=messages, max_tokens=900, timeout=45, override_model=preferred)
            except Exception as exc:
                logger.warning("Discuss AI reply failed: %s", exc)
                reply_text = "I saved your note in this topic, though I hit a temporary snag generating a reply. Try again in a moment."

            reply_clean = (reply_text or "").strip() or "Got it — saved to this topic."

            ar = c.post(
                "/discuss_messages",
                params={"select": "id,topic_id,role,body,created_at"},
                json={"topic_id": tid, "role": "assistant", "body": reply_clean},
            )
            if not ar.is_success or not ar.json():
                raise HTTPException(502, "Couldn't save Helm's reply.")
            assistant_msg = ar.json()[0]

            now_iso = datetime.now(timezone.utc).isoformat()
            upd = c.patch(
                "/discuss_topics",
                params={"id": f"eq.{tid}", "select": "id,title,summary,project_id,area_id,created_at,updated_at"},
                json={"summary": _snippet(reply_clean, 120), "updated_at": now_iso},
            )
            updated_topic = upd.json()[0] if (upd.is_success and upd.json()) else {**topic, "summary": _snippet(reply_clean, 120), "updated_at": now_iso}

            return {
                "topic": updated_topic,
                "user_message": user_msg,
                "assistant_message": assistant_msg,
            }
