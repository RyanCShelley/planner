# Planner

A personal planner that turns goals into actions. Replaces Akiflow.
Plan: https://claude.ai/artifact/YaaPdyPR86EHUbw6YGGAFt

| Part | Where |
|---|---|
| UI (Next.js, React, TypeScript, Tailwind, PWA) | `app/`, `components/`, `lib/` |
| API (Python FastAPI, Vercel Python function) | `api/index.py` |
| Database (Supabase Postgres, row-level security) | `db/migrations/` (applied by `scripts/migrate.mjs`) |
| Tests | `tests/` (API), `db/tests/` (database), `e2e/` (browser) |

## One-time setup

1. **Vercel:** Add New > Project > import this repo. Framework: Next.js. Defaults are fine.
2. **Supabase:** in the Vercel project, Storage > Marketplace > Supabase > connect to this project (US East). The `NEXT_PUBLIC_SUPABASE_*` variables are added for you. Also add `SUPABASE_URL` with the same value as `NEXT_PUBLIC_SUPABASE_URL`.
3. **Schema:** nothing to do. Every production deploy runs `scripts/migrate.mjs`, which applies any new file in `db/migrations/` once, using `POSTGRES_URL_NON_POOLING` (added by the Supabase integration). The deploy fails if it can't.
4. **Google sign-in:** Supabase > Authentication > Providers > Google. Create an OAuth client in Google Cloud (Web application) and use the callback URL Supabase shows. Then in Supabase > Authentication > URL Configuration set Site URL to the Vercel URL and add `<vercel-url>/auth/callback` and `http://localhost:3000/auth/callback` to Redirect URLs.
5. Redeploy. Sign in with Google; your five areas appear on the Actions page.

## Local development

```bash
npm install
pip install -r requirements.txt uvicorn pytest
vercel env pull .env.local   # or copy .env.example and fill it in
npm run dev                  # Next.js on :3000, FastAPI on :8000 (proxied at /api)
python3 -m pytest tests      # API tests
```

## Tests

Every pull request runs `.github/workflows/ci.yml`: type check, API tests, a local Supabase with the
migrations applied exactly as production applies them, database checks (grants, seeded areas,
row-level security), and browser tests of the daily flows at Mac and iPhone widths.

```bash
python3 -m pytest tests                                  # API
DATABASE_URL=postgres://... scripts/test-db.sh --shim    # database, on plain Postgres
npx playwright test                                      # browser; needs a local Supabase (see ci.yml)
```

### Scheduled reminders

A task with a time can send a Web Push notification to registered devices while
the task is open. Times use the planner's America/New_York timezone. On iPhone,
open Helm from your Home Screen and enable notifications under Sync & Alerts.

For production, set `SUPABASE_SERVICE_ROLE_KEY` and a generated `CRON_SECRET` as
server-only environment variables in Vercel, alongside the existing VAPID keys.
Supabase pg_cron (migration 0019) calls `/api/push/reminders` every minute with
`CRON_SECRET` as a Bearer token. Store the same value in Supabase Vault once:

```sql
select vault.create_secret('<CRON_SECRET>', 'helm_cron_secret');
```

The same secret drives the Teamwork work brief (migration 0039): pg_cron calls `/api/cron/work-brief` at
10:30 and 11:30 UTC on weekdays, and the API acts only on the run that is 6 AM in New York, so the brief
arrives at 6:30 AM ET all year, Monday to Friday. People who switched the brief off are skipped.

Until that secret exists the jobs do nothing. Check runs with
`select * from cron.job_run_details order by start_time desc limit 5;`.

### Secrets and server-only data

- Google Calendar tokens are write-only from the browser (migration 0032). The sign-in callback saves them
  through `save_google_tokens()`; only the API reads them, with `SUPABASE_SERVICE_ROLE_KEY`. That key must be
  set in Vercel for **Production and Preview**, or the calendar answers 503.
- Personal capture tokens (`public.capture_tokens`) store only a SHA-256 hash. The API resolves a token with
  `capture_token_user()`; the browser can list and revoke tokens but never read a hash.
- The Teamwork API key for the work brief (`work_brief_settings.api_key`, migration 0039) is server-only too:
  the browser sees the site and the on/off switch, can disconnect, and never reads the key. Helm only reads Teamwork.
- AI routes have a loop guard of 30 calls per person per minute (`ai_call_allowed()`). It is not a spending cap.
- Python packages: edit `requirements.in`, then regenerate the pinned `requirements.txt` with
  `uv pip compile requirements.in -o requirements.txt --python-version 3.12`. Dependabot opens weekly bumps.
- `/api/health` is public and returns only `{"ok": true}`.

### Who can sign in

Sign-up is invite only. A database trigger (migration 0018) refuses any new account
whose email isn't in `private.signup_allowlist`; existing accounts are unaffected.
Add someone in the Supabase SQL editor:

```sql
insert into private.signup_allowlist (entry) values ('name@example.com');  -- or '@example.com' for a domain
```

The API also accepts only the emails in `HELM_ALLOWED_EMAILS` (comma-separated, same
format) when that Vercel variable is set. For local E2E runs, allow `@test.local`.

### Claude (Helm MCP)

Claude reads and changes Helm through a remote MCP server at `/api/mcp` (Settings → Claude has the steps).
Claude signs in with Supabase Auth's OAuth 2.1 server, so its token is an ordinary Supabase token for the
user and every tool runs under row-level security. One-time setup in the Supabase dashboard:

1. **Authentication → OAuth Server**: turn it on, set the authorization path to `/oauth/consent`, and turn on
   **Allow dynamic client registration** (Claude registers itself).
2. **Authentication → URL Configuration**: the Site URL must be the production Helm URL, because the consent
   page is Site URL + `/oauth/consent`.

Connected apps are listed, and can be disconnected, in Settings → Claude. Locally, run
`python3 scripts/enable-oauth-server.py supabase` before `supabase start`.
