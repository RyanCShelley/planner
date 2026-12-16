# Helm Tasks Page (`/actions`) — Claude Code Handoff Spec

This folder contains the approved interactive HTML mockup and implementation spec for redesigning the **Tasks (`/actions`)** page on desktop and mobile.

- **Reference Mockup (Desktop + Mobile toggle)**: `docs/helm-redesign/tasks-mock.html`
- **Scope**: **Tasks page (`/actions`) only.** Do **not** modify `/helm`, the brand logo, or `components/nav.tsx`.

> **Product Context**: Teamwork Desktop houses all SMA marketing/client work. **Helm** houses Ryan's personal life—home chores, family, money/admin, personal growth, and personal projects/side ventures. Keep the UI calm, pared-down, light-mode (`color-scheme: light` — **never dark-on-dark** on native `<select>`, `<option>`, or `<input>` controls), and preserve the full left sidebar (with Areas) and AI top bar (`What do I need?`, `Ask Helm`, `+ Capture ⌘K`).

---

## Core Mental Model
- **Batches** = day-to-day personal groupings (NOT long-term multi-step projects). Seed **4 cohesive default batches** mapped to Helm's Atlantic Navigator / Area colors (plus allow creating custom batches anytime):
  1. **Home & Errands** (`#009E91` Teal)
  2. **Family** (`#8063BC` Indigo — *Husband · Father*)
  3. **Money & Admin** (`#E0A800` Sunlight)
  4. **Personal Growth** (`#2474C6` Ocean — *Faith · Fortitude*)
- **Projects** = longer-term goals (`#0B2436` Navy) — clearly labeled `Project`.
- **Today's Top 3** = uses Helm's existing Daily 3 (`day_picks` / `pick_rank` 1–3).
  - **Do NOT** add a separate "Important" flag.
  - **Do NOT** add random `#tags` (`#quick`, `#errand`, etc. were explicitly cut to keep the system dead simple).

---

## Data Model & Migration
1. Add `db/migrations/0048_task_batches.sql`:
   - `task_batches` table (`id uuid pk default gen_random_uuid()`, `user_id uuid not null`, `name text not null`, `subtitle text`, `color text not null`, `sort_order int default 0`, `is_default boolean default false`, `created_at timestamptz default now()`), with RLS policies matching existing user-owned tables.
   - `alter table items add column if not exists batch_id uuid references task_batches(id) on delete set null;`
2. Seed the 4 default batches automatically for the signed-in user when `task_batches` is empty (same pattern as `seedValues()` in `components/life-deck.tsx`).
3. Update `lib/types.ts` (`TaskBatch`, `Item.batch_id?: string | null`) and `lib/data.ts` (`useBatches`, `saveBatch`, `deleteBatch`).

---

## Files to Update / Add
- `app/(app)/actions/page.tsx`
- `components/task-groups.tsx`
- `components/batch-assistant-drawer.tsx` *(new — slide-over AI Batch Assistant)*
- `lib/types.ts`, `lib/data.ts`, `lib/tasks-view.ts`
- `db/migrations/0048_task_batches.sql`
- Optional: `components/capture-panel.tsx` (lightweight inline `✨ Helm suggests: [Batch]` hint when typing a new task)

---

## Desktop Layout (`docs/helm-redesign/tasks-mock.html` — Desktop tab)
1. **Preserve full Helm chrome**: Keep the full left sidebar (nav + Areas) and full top bar (`What do I need?`, `Ask Helm`, `+ Capture ⌘K`).
2. **Page header tabs**: `Active` | `Completed`.
3. **Single Teamwork-clean toolbar** (replaces the old 7-pill row + Area/Role dropdowns):
   - Left: `All Active Tasks` (or `Completed Tasks`)
   - Right:
     - Inline `Search` input
     - Styled **`Sort by: Batch`** button + popover (*Batch / Project A–Z*, *Due Date*, *Today's Three first*, *Role / Area*) — do **not** use an unstyled native `<select>`
     - Styled **`Filter`** button with active filter count badge + popover:
       - *When*: `Today`, `This Week`, `Unbatched`, `All Active`
       - *Batch or Project*: explicitly styled white `<select>` (`bg-white text-navy`)
       - *Today's Three only* checkbox
       - **No `#tags`**
     - **`✨ Help me batch`** button with unbatched count badge (opens `BatchAssistantDrawer`)
     - Primary **`+ Add task`** button
4. **Active filter status strip** (subtle blue left border):
   - Saved-view switcher (`Ryan's Tasks (Today) ▾` → Today, This Week, Unbatched, Today's Three, All Active) · `You're viewing X filtered results` · `Clear Filter`
5. **Prominent `★ Today's Top 3` pinned block** (shown at the very top when viewing `Today` or `Today's Three`):
   - Numbered `1`, `2`, `3` slots (`Do these first`) with circular check-off, title, batch pill, due date, and `Unpin`.
   - Open slots show a dashed prompt (`hover any task below and click ☆ Top 3 to pin it here`).
   - Tasks pinned in Today's Top 3 are excluded from the batch groups below while viewing Today (no duplicates).
6. **Flat, airy collapsible list below** (no heavy nested card-inside-card boxes):
   - Clean collapsible headers for each Batch, Project, and `Unbatched` (with a `✨ Auto-batch these X` pill on the Unbatched header).
   - Hovering any row reveals **`☆ Top 3`** to pin it into an open Today's Top 3 slot.

---

## Mobile Layout (`docs/helm-redesign/tasks-mock.html` — Mobile tab)
- **Helm-native Atlantic Navigator styling** (crisp white cards with `#DCE4EB` borders — not glossy iOS gradients). Keep Helm's existing mobile bottom `TabBar` from `components/nav.tsx`.
- Top header: `Tasks` + **`✨ Batch [N]`** button.
- Compact 2×2 summary strip: `Today`, `Today's Three`, `Unbatched`, `All Tasks`.
- When viewing `Today` or `Today's Three`, pin the numbered **`★ Today's Top 3`** block at the very top, followed by `Also Today` below with `☆ Top 3` buttons.

---

## AI Batch Assistant (`components/batch-assistant-drawer.tsx`)
- Triggered by **`✨ Help me batch`** in the toolbar, **`✨ Auto-batch these`** on the Unbatched header, or **`✨ Batch`** on mobile.
- Scans open tasks with `batch_id === null && project_id === null`.
- Calls an API route (using Helm's existing Claude/Ask Helm setup) with the user's batches/projects and unbatched task titles, returning `{ taskId, suggestedBatchId, reason }[]`.
- Shows each task with an editable batch dropdown, individual **Accept**, and a 1-click **`Apply All (N)`** button.

---

## Verification Checklist
- [ ] Only `/actions` (Tasks) and its supporting batch/AI files are modified (`/helm` and brand logo untouched).
- [ ] `color-scheme: light` enforced on `:root`; zero dark-on-dark `<select>`, `<option>`, or `<input>` controls when OS is in dark mode.
- [ ] Full Helm sidebar (with Areas) and AI top bar remain visible on desktop `/actions`.
- [ ] `Today's Top 3` enforces max 3 active picks via `day_picks` and never duplicates items in the Today list.
- [ ] `npx tsc --noEmit`, lint, and tests pass; verified on desktop (1280px+) and mobile (390px).
