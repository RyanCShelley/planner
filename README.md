# Helm

A calm, AI-powered personal planner and daily companion for Mac, iPad, and iPhone.

| Part | Where |
|---|---|
| UI (Next.js 16, React 19, TypeScript, Tailwind 4, PWA) | `app/`, `components/`, `lib/` |
| API (Python FastAPI, Vercel Python function) | `api/index.py`, `api/chat.py`, `api/morning.py`, `api/wrap.py`, `api/discuss.py`, `api/llm.py` |
| Database (Supabase Postgres, row-level security) | `db/migrations/` (`0001`–`0061`, applied by `scripts/migrate.mjs`) |
| Tests | `lib/*.test.ts` (unit), `tests/` (API), `db/tests/` (database & RLS), `e2e/` (Playwright) |

## Core screens

- **Today (`/helm`):** Daily focus hero card with rotating classical art & Daily brief, `Open story`, Disciplines row, Today's plan (shorter timed calendar + Teamwork group + personal tasks), Morning ritual, Workday wrap (4 PM weekdays), Daily review (9 PM every day), Days off, and docked Ask Helm.
- **Ask Helm:** Saved daily chat with immediate single-task edits + Undo, server-backed Approval cards for deletes / bulk edits / `Replan my day`, voice capture with Review + Show original, and AI model picker in Settings.
- **Events (`/events`):** View-only 14-day upcoming Google Calendar grouped by day, including all-day events.
- **Tasks (`/actions`):** Grouped by area (or batch/project), one tag per task, subtasks with their own dates, and streamlined Task sheet.
- **Discuss (`/discuss`):** Saved per-topic conversations with Helm, optionally linked to a project.
- **Projects (`/projects`, `/projects/[id]`):** Two-tab workspace (**Ideas & batches** + **Timeline**) with Goal + By when box, Idea dump, Suggested batches, Visual timeline Gantt, and Ready to add scheduling.
- **Life Plan (`/areas`):** Ultimate Purpose hero, Life areas grid with Financial vision and Personal development cards, plus `Edit life plan` (Daily deck, Mission & Resolutions, Financial Focus, Focus Areas & Roles).
- **Notebooks (`/notebooks`), Weekly review (`/review`), Disciplines (`/disciplines`), Celebrate (`/celebrate`), Settings (`/settings`):** Unified reflection and connection surfaces.

## Local development

```bash
npm install
pip install -r requirements.txt uvicorn pytest
vercel env pull .env.local   # or copy .env.example and fill it in
npm run dev                  # Next.js on :3000, FastAPI on :8000 (proxied at /api)
```

## Tests

Every pull request runs `.github/workflows/ci.yml`: TypeScript lint, JS unit tests, Python API tests, a local Supabase with `db/migrations/` applied by `scripts/migrate.mjs`, database RLS checks (`db/tests/rls.sql`), Next.js production build, and Playwright E2E tests at Mac (`1440×900`) and iPhone (`390×844`) widths.

```bash
npm run lint
npm run test:unit
python3 -m pytest tests
DATABASE_URL=postgres://... scripts/test-db.sh --shim
npx playwright test
```

## Scheduled reminders & secrets

- **Reminders & crons:** Supabase `pg_cron` calls `/api/push/reminders` every minute with `CRON_SECRET` (`vault.create_secret('<CRON_SECRET>', 'helm_cron_secret')`), firing task reminders, weekday Morning ritual (`07:30`), weekday Workday wrap (`16:00`), daily evening Daily review (`21:00`, skips Morning/Wrap on weekends and configured `days_off`), and Sunday needs check-ins.
- **Server-only secrets:** Google Calendar tokens (`save_google_tokens()`), Teamwork API key (`work_brief_settings.api_key`), and SHA-256 hashed Apple Shortcut capture tokens (`capture_tokens`) are never readable by the browser.
- **Sign-in allowlist:** Sign-up is invite-only via `private.signup_allowlist` and `HELM_ALLOWED_EMAILS`.
- **Health check:** `/api/health` is public and returns `{"ok": true}`.

## Claude (Helm MCP)

Claude connects to Helm over a remote stateless MCP server at `/api/mcp` via Supabase Auth OAuth 2.1 (`Settings → Connections`). Every tool runs under row-level security with Ryan's user token, covering tasks, subtasks, projects, goals, notes, saved daily chats, Discuss topics, daily/weekly reviews, and days off.

One-time Supabase dashboard setup:
1. **Authentication → OAuth Server:** enable OAuth Server, set authorization path to `/oauth/consent`, and enable **Allow dynamic client registration**.
2. **Authentication → URL Configuration:** set Site URL to the production Helm URL.
3. Locally, run `python3 scripts/enable-oauth-server.py supabase` before `supabase start`.
