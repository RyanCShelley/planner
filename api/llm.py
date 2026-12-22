"""Curated AI models (Vercel AI Gateway) and multi-turn LLM calls for Ask Helm."""

from __future__ import annotations

import logging
import os
import httpx
from fastapi import HTTPException

logger = logging.getLogger("helm.llm")

# Curated models available on Vercel AI Gateway (C5).
AI_MODELS: list[dict[str, str]] = [
    {
        "id": "anthropic/claude-sonnet-4.5",
        "label": "Claude Sonnet 4.5",
        "provider": "Anthropic",
        "note": "Balanced speed and planning quality (recommended)",
    },
    {
        "id": "anthropic/claude-opus-4.5",
        "label": "Claude Opus 4.5",
        "provider": "Anthropic",
        "note": "Deepest reasoning for complex replans and reflection",
    },
    {
        "id": "anthropic/claude-haiku-4.5",
        "label": "Claude Haiku 4.5",
        "provider": "Anthropic",
        "note": "Fastest responses for quick task capture",
    },
    {
        "id": "openai/gpt-5",
        "label": "GPT-5",
        "provider": "OpenAI",
        "note": "Strong general planning and synthesis",
    },
    {
        "id": "openai/gpt-4o-mini",
        "label": "GPT-4o mini",
        "provider": "OpenAI",
        "note": "Lightweight and fast",
    },
    {
        "id": "google/gemini-2.5-pro",
        "label": "Gemini 2.5 Pro",
        "provider": "Google",
        "note": "Long-context reasoning across tasks and notes",
    },
    {
        "id": "google/gemini-2.5-flash",
        "label": "Gemini 2.5 Flash",
        "provider": "Google",
        "note": "Quick everyday assistant",
    },
]

ALLOWED_MODEL_IDS: set[str] = {m["id"] for m in AI_MODELS}


def resolve_ask_model(user_model: str | None = None) -> str:
    """Return the validated AI Gateway model id for Ask Helm."""
    if user_model and user_model in ALLOWED_MODEL_IDS:
        return user_model
    return os.environ.get("HELM_MODEL_ASK", "anthropic/claude-sonnet-4.5")


def call_llm_messages(
    system: str,
    messages: list[dict],
    *,
    model: str | None = None,
    max_tokens: int = 1536,
    timeout: float = 45,
) -> tuple[str, str]:
    """Call the configured LLM with multi-turn messages. Returns (text, used_model)."""
    chosen = resolve_ask_model(model)
    gateway_err: str | None = None

    gateway_key = os.environ.get("AI_GATEWAY_API_KEY")
    if gateway_key:
        r = httpx.post(
            "https://ai-gateway.vercel.sh/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {gateway_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": chosen,
                "max_tokens": max_tokens,
                "messages": [{"role": "system", "content": system}, *messages],
            },
            timeout=timeout,
        )
        if r.status_code < 400:
            text = (r.json()["choices"][0]["message"]["content"] or "").strip()
            return text, chosen
        logger.warning("AI Gateway error %s: %s", r.status_code, r.text[:300])
        gateway_err = f"AI Gateway returned {r.status_code}"

    openai_key = os.environ.get("OPENAI_API_KEY")
    if openai_key:
        openai_model = os.environ.get("OPENAI_CHAT_MODEL", "gpt-4o-mini")
        r = httpx.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {openai_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": openai_model,
                "max_tokens": max_tokens,
                "messages": [{"role": "system", "content": system}, *messages],
            },
            timeout=timeout,
        )
        if r.status_code < 400:
            text = (r.json()["choices"][0]["message"]["content"] or "").strip()
            return text, openai_model
        logger.warning("OpenAI error %s: %s", r.status_code, r.text[:300])
        raise HTTPException(502, "Helm couldn't reach the AI model right now. Try again.")

    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if api_key:
        anthropic_model = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-4-20250514")
        r = httpx.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": anthropic_model,
                "max_tokens": max_tokens,
                "system": system,
                "messages": [
                    {"role": m["role"], "content": m["content"]}
                    for m in messages
                    if m.get("role") in ("user", "assistant")
                ],
            },
            timeout=timeout,
        )
        if r.status_code < 400:
            blocks = r.json().get("content", [])
            text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
            return text, anthropic_model
        logger.warning("Anthropic error %s: %s", r.status_code, r.text[:300])
        raise HTTPException(502, "Helm couldn't reach the AI model right now. Try again.")

    if gateway_err:
        raise HTTPException(502, "Helm couldn't reach the AI model right now. Try again.")
    raise HTTPException(503, "Set AI_GATEWAY_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in Vercel.")
