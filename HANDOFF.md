# Helm handoff

As of 2026-12-22. This document summarizes the current architecture, live features, conventions, and remaining work after completing Parts 1–7 of the Helm rebuild.

## Stack & infrastructure

| Part | What | Where |
| --- | --- | --- |
| UI | Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Tiptap rich text, PWA | `app/`, `components/`, `lib/` |
| API | Python FastAPI Vercel function (`/api/*` rewrite); routes registered directly on `app` | `api/index.py`, `api/chat.py`, `api/morning.py`, `api/wrap.py`, `api/discuss.py`, `api/llm.py` |
| Database | Supabase Postgres with strict RLS (`user_id = auth.uid()`) & Realtime | `db/migrations/0001`–`0061` |
| Data layer | Shared `TableStoreRegistry` in `lib/data.ts` (`useTable` / `useTableRows`, realtime + `mutate()`) | `lib/data.ts` |
| Hosting | Vercel production deploys from `main` (runs `scripts/migrate.mjs` before `next build`) | `RyanCShelley/planner` |

## What is built & live (Parts 1–7)

| Area | Summary | Key files / migrations |
| --- | --- | --- |
| **Today & Nav (Part 1 + Polish)** | Focus hero card with rotating classical art per screen slot, Daily brief, `Open story`, Disciplines row, shorter timed-only Today calendar, Teamwork group (weekdays only, Move/Remove audit log), personal tasks, Ask Helm docked rail & mobile drawer | `app/(app)/helm/page.tsx`, `components/today/*`, `components/nav.tsx`, `lib/today.ts`, `lib/art.ts`, `0055`, `0057` |
| **Tasks & Task Sheet (Part 2 + Polish)** | Grouped by area or batch/project, one factual tag per task, single-level subtasks with independent dates, streamlined Task sheet with 1-tap Delete + inline confirm | `app/(app)/actions/page.tsx`, `components/item-sheet.tsx`, `lib/tasks-view.ts`, `0056` |
| **Ask Helm (Part 3)** | Persistent daily chat, immediate small task edits with Undo, server-enforced Approval cards for deletes / bulk updates / `Replan my day`, Voice capture with Review + Show original, AI model picker in Settings | `api/chat.py`, `api/llm.py`, `components/ask-helm.tsx`, `components/voice-capture-sheet.tsx`, `components/ai-model-settings.tsx`, `0058` |
| **Brand & Sign-in** | Bolder compass wheel SVG inside the app, darker navy gradient app icons (`#113D73 → #0A223D`), rebuilt `/login` screen | `app/login/page.tsx`, `components/brand/helm-compass.tsx`, `app/icon.png`, `app/apple-icon.png` |
| **Morning Ritual (Part 4)** | 5-step flow (Life plan, Financial vision, Core 4 review, Devotional, Personal development check-off), Morning preview (`Up next` + `Swap`), AI Daily brief, `Open story` full-screen swipe | `api/morning.py`, `components/morning/*`, `components/today/open-story.tsx`, `0059` |
| **Wrap, Daily Review & Days Off (Part 5)** | 3-step 4 PM weekday Workday wrap with AI date suggestions, 9 PM Daily review (Core 4 1–5 ratings, value check, win, 3 personal dev questions, AI Tonight summary), E3 day total (tasks + Teamwork moves + disciplines, never events), Days off & calendar holiday detection | `api/wrap.py`, `components/wrap/*`, `lib/wrap.ts`, `lib/days-off.ts`, `0060` |
| **Projects & Life Plan (Part 6)** | Two-tab Projects workspace (`Ideas & batches` + `Timeline` Gantt with `Suggest dates` & `Ready to add`), Goal + By when box; Life Plan overview with Ultimate Purpose hero, Ryan's own areas, Financial vision & Personal development cards, plus `Edit life plan` mode | `components/projects/project-workspace.tsx`, `lib/project-timeline.ts`, `app/(app)/projects/[id]/page.tsx`, `app/(app)/areas/page.tsx` |
| **Events, Discuss, Settings & MCP (Part 7A)** | View-only 14-day Events page (all-day events included), Discuss saved topic threads with optional project links, unified Settings Connections (Calendar, Teamwork, AI model, Claude — no GitHub), expanded `/api/mcp` tools for subtasks, chats, Discuss, reviews, and days off | `app/(app)/events/page.tsx`, `app/(app)/discuss/page.tsx`, `api/discuss.py`, `app/(app)/settings/page.tsx`, `api/index.py`, `0061` |
| **Reflection Pages & Cleanup (Part 7B)** | Refreshed Disciplines (Today summary banner), Celebrate (Latest win hero + quick `+ Add a win`), Notebooks, and Weekly review; removed dead legacy morning/wrap/project-step files (`start-end-day.tsx`, `project-plan.tsx`, `plan-view.tsx`) | `app/(app)/disciplines/page.tsx`, `app/(app)/celebrate/page.tsx`, `app/(app)/notebooks/page.tsx`, `app/(app)/review/page.tsx` |

## Remaining optional follow-ups

- **Native iPhone app (Capacitor — Sections A–B):** Parked on draft PR #113 while focusing on the web PWA first. Revisit when ready to set up Xcode / APNs / dynamic route handling.
- **Small operational checks (Section H):**
  - Test moving a task with subtasks to the real Teamwork instance once.
  - Pick additional Today artwork photos (verifying rights for each).
  - Verify iOS Safari tap-zoom fix on physical iPhone.
  - Decide whether to close older superseded PRs.

## Conventions & testing notes

- **API route registration:** Register FastAPI routes directly on `app` via `register_*_routes(app, ...)` (avoid `app.include_router` which breaks route introspection tests).
- **RLS & migrations:** Never reuse a migration number (`0061` is latest). Always add RLS isolation checks in `db/tests/rls.sql` and test applying migrations twice cleanly.
- **E2E tests:** CI runs Playwright at both `mac` (`1440×900`) and `iphone` (`390×844`) widths against a shared local Supabase database. Always use `uid()` for unique test records and verify zero horizontal overflow across 390px, 834px, and 1440px.
