# Helm Redesign — Claude Code Handoff Spec

This folder contains the approved interactive HTML mockups and visual assets for redesigning **At the Helm (`/helm`)**, **Tasks (`/actions`)**, and the **brand logo** on both desktop and mobile.

## Reference Mockups & Assets
- **New Logo**: `public/helm-captain.png` (transparent PNG, navy + ocean blue captain steering a ship's wheel)
- **At the Helm (Desktop)**: `docs/helm-redesign/helm-desktop-mock.html`
- **At the Helm (Mobile)**: `docs/helm-redesign/helm-mobile-mock.html`
- **Tasks + Batches + Today's Top 3 + AI Batcher (Desktop & Mobile toggle)**: `docs/helm-redesign/tasks-mock.html`

> **Product Principle**: Teamwork Desktop houses all SMA marketing/client work. **Helm** houses Ryan's personal life—home chores, family, money/admin, personal growth, and personal projects/side ventures. Keep the UI calm, pared-down, light-mode (`color-scheme: light` — **never dark-on-dark** on native selects/checkboxes), and always preserve the full left sidebar (with Areas) and AI top bar (`What do I need?`, `Ask Helm`, `+ Capture ⌘K`).

---

## Part 1: Brand Logo Update

### Files
- `public/helm-captain.png` *(already committed)*
- `components/brand/helm-logo.tsx`
- `components/today-summary.tsx`

### Changes
1. Update `HelmMark` / `HelmLockup` in `components/brand/helm-logo.tsx` to render `/helm-captain.png` cleanly in the sidebar and mobile top bar lockup (keeping `helm.` wordmark with the ocean dot).
2. In `components/today-summary.tsx`, display `/helm-captain.png` inside a crisp rounded emblem container beside the **At the Helm** heading (see `helm-desktop-mock.html` and `helm-mobile-mock.html`).

---

## Part 2: "At the Helm" (`/helm`) Redesign

### Files
- `app/(app)/helm/page.tsx`
- `components/today-summary.tsx`
- `components/life-deck.tsx`
- `components/disciplines.tsx`
- `components/start-end-day.tsx`
- `lib/types.ts` + `lib/data.ts` + `db/migrations/0048_helm_redesign.sql` (for optional `daily_focus text` on `day_checkins`)

### Target Layout (Top to Bottom)
1. **Header + Focus for the Day** (`components/today-summary.tsx`):
   - Greeting + date + emblem + heading **`At the Helm`**.
   - Inline-editable **Focus for the Day** field (saved to `day_checkins.daily_focus` via `saveCheckin`).
2. **Task Overview** (`components/today-summary.tsx`):
   - Section header `Task Overview` with an `Open Tasks ›` link on the right.
   - 4 clickable stat cards (2×2 grid on mobile, 4 columns on desktop):
     - **Due Today** → `/actions?show=today`
     - **Past Due** *(renamed from Overdue)* → `/actions?show=overdue`
     - **Not Scheduled** → `/actions?show=nodate`
     - **Done Today** → `/actions?show=today`
3. **2-Column Core** (`app/(app)/helm/page.tsx`):
   - **Remove** `TodayThree`, the standalone `Go to Tasks ›` button, `NotScheduled`, and the small `End the day` text link from `/helm`.
   - Render a balanced 2-column grid (`grid gap-5 md:grid-cols-2 items-stretch`) stacking cleanly on mobile:
     - **Left**: `StartDay` (`components/start-end-day.tsx`) — keep the 4-step morning checklist and pin the `First Focus Block` footer to the bottom of the card (`flex flex-col`, `mt-auto`).
     - **Right**: New `LifePlanCard` (`components/life-deck.tsx`) — elevate `DeckRing` into a full-height card using `useDeckToday()`:
       - Interactive preview card cycling through today's `stack` slides (Mission, Today's Value, Financial Focus, Core 4)
       - Compact 2×2 Core 4 Areas snapshot
       - Footer with story ring, read status/streak badge, and `Play Deck` button (with a clean setup state when `!cards.length`).
4. **Full-Width Discipline Track** (`components/disciplines.tsx`):
   - Update `TodayDisciplines` to span full width below the 2-column core:
     - **Desktop (`lg:`)**: 2-column split inside the card — checkable discipline pills with streaks on the left; daily progress (`X of Y today` + progress bar), 7-day `M–S` rhythm dots, and `See month ›` on the right.
     - **Mobile**: header + progress bar on top, wrapped touch-friendly pills in the middle, compact 7-day strip along the bottom.
5. **Bottom Daily Review Card** (`components/start-end-day.tsx` + `app/(app)/helm/page.tsx`):
   - Add a persistent full-width **Daily Review** card anchored at the bottom of `/helm` showing the scheduled evening time (`settings?.evening_time ?? "16:00"`), brief 4-step summary, and a `Start Daily Review →` button (full-width on mobile) that opens the existing `EndDay` modal.

---

## Part 3: Tasks (`/actions`) Redesign — Batches, Today's Top 3 & AI Batching

### Mental Model
- **Batches** = day-to-day personal groupings (NOT long-term multi-step projects). Start every user with **4 cohesive default batches** mapped to Helm's exact Atlantic Navigator / Area colors (plus the ability to create custom batches):
  1. **Home & Errands** (`#009E91` Teal)
  2. **Family** (`#8063BC` Indigo — *Husband · Father*)
  3. **Money & Admin** (`#E0A800` Sunlight)
  4. **Personal Growth** (`#2474C6` Ocean — *Faith · Fortitude*)
- **Projects** = longer-term goals (`#0B2436` Navy) — clearly labeled `Project`.
- **Today's Top 3** = uses Helm's existing Daily 3 (`day_picks` / `pick_rank` 1–3). **Do NOT** invent a separate "Important" flag or random `#tags` (`#quick`, `#errand`, etc. were explicitly rejected to keep the system dead simple).

### Data Model & Migration
- Add `db/migrations/0048_helm_redesign.sql`:
  - `day_checkins.daily_focus text` (nullable)
  - `task_batches` table (`id uuid pk`, `user_id uuid`, `name text`, `subtitle text`, `color text`, `sort_order int`, `is_default boolean`, `created_at timestamptz`, RLS scoped to `user_id`)
  - `items.batch_id uuid references task_batches(id) on delete set null` (nullable)
- Seed the 4 default batches automatically for the signed-in user if `task_batches` is empty (same pattern as `seedValues()` in `components/life-deck.tsx`).
- Update `lib/types.ts` and `lib/data.ts` (`useBatches`, `saveBatch`, `deleteBatch`).

### Files
- `app/(app)/actions/page.tsx`
- `components/task-groups.tsx`
- `components/today-three.tsx` (or new pinned `TopThreeBlock` inside `components/task-groups.tsx`)
- `components/batch-assistant-drawer.tsx` (new slide-over AI Batch Assistant wired to Ask Helm / API route)
- `components/capture-panel.tsx` (optional live AI batch suggestion on capture)

### Desktop Layout (Reference: `docs/helm-redesign/tasks-mock.html` — Desktop tab)
- **Keep full Helm sidebar (with Areas) and full top bar (`What do I need?`, `Ask Helm`, `+ Capture ⌘K`)**.
- **Top header tabs**: `Active` | `Completed`.
- **Single Teamwork-clean toolbar**:
  - Left: `All Active Tasks`
  - Right:
    - Inline `Search` input
    - Styled **`Sort by: Batch`** button + popover (*Batch / Project A–Z*, *Due Date*, *Today's Three first*, *Role / Area*) — **do not** use an unstyled native `<select>`
    - Styled **`Filter`** button with active filter count badge + popover:
      - *When*: `Today`, `This Week`, `Unbatched`, `All Active`
      - *Batch or Project*: white background `<select>` (`bg-white text-navy`)
      - *Today's Three only* checkbox
      - **No random `#tags`**
    - **`✨ Help me batch`** button with unbatched count badge (opens the slide-over AI Batch Assistant)
    - Primary **`+ Add task`** button
- **Active filter status strip** (left blue accent border):
  - Saved-view switcher (`Ryan's Tasks (Today) ▾` → Today, This Week, Unbatched, Today's Three, All Active) · `You're viewing X filtered results` · `Clear Filter`
- **Prominent `★ Today's Top 3` pinned block** (shown at the very top when viewing `Today` or `Today's Three`):
  - Numbered `1`, `2`, `3` slots (`Do these first`) with circular check-off, title, batch pill, due date, and `Unpin`.
  - Open slots show a clean dashed prompt (`hover any task below and click ☆ Top 3 to pin it here`).
  - Tasks pinned in Today's Top 3 are excluded from the batch groups below while viewing Today (zero duplicates).
- **Flat, airy collapsible list below** (no heavy nested card-inside-card boxes):
  - Clean section headers for each Batch, Project, and `Unbatched` (with a `✨ Auto-batch these X` pill on the Unbatched header).
  - Hovering any row reveals **`☆ Top 3`** to pin it into an open Today's Top 3 slot.

### Mobile Layout (Reference: `docs/helm-redesign/tasks-mock.html` — Mobile tab)
- **Helm-native styling** (crisp white cards with `#DCE4EB` borders and Atlantic Navigator accents — **not** glossy iOS Reminders gradients). Keep Helm's existing bottom `TabBar` from `components/nav.tsx`.
- Top header: captain logo + `Tasks` + **`✨ Batch [N]`** button.
- Compact 2×2 summary strip: `Today`, `Today's Three`, `Unbatched`, `All Tasks`.
- When viewing `Today` or `Today's Three`, pin the numbered **`★ Today's Top 3`** block at the very top, followed by `Also Today` below with `☆ Top 3` buttons.

### AI Batch Assistant (`components/batch-assistant-drawer.tsx`)
- Triggered by **`✨ Help me batch`** in the toolbar, **`✨ Auto-batch these`** on the Unbatched header, or **`✨ Batch`** on mobile.
- Scans open tasks with `batch_id === null && project_id === null`.
- Calls an API endpoint (using the existing Claude/Ask Helm backend setup) with the user's current batches/projects + unbatched task titles, returning `{ taskId, suggestedBatchId, reason }[]`.
- Displays each task with its suggested batch dropdown (editable), individual **Accept**, and a 1-click **`Apply All (N)`** button.
- On `+ Add task`, optionally show a lightweight inline `✨ Helm suggests: [Batch]` hint with a one-click `Use` action.

---

## Verification Checklist
- [ ] `color-scheme: light` enforced on `:root`; zero dark-on-dark `<select>`, `<option>`, or `<input>` controls when OS is in dark mode.
- [ ] Full Helm sidebar (including Areas) and AI top bar remain visible on desktop `/helm` and `/actions`.
- [ ] `Today's Top 3` enforces max 3 active picks, persists via existing `day_picks`, and never duplicates items in the Today list.
- [ ] Existing TypeScript check (`npx tsc --noEmit`), lint, and tests pass.
- [ ] Verified on both desktop (1280px+) and mobile (390px) viewports.
