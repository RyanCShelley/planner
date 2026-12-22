# Helm rebuild: what is done and what is left

As of December 22, 2026. This replaces `HANDOFF.md` and `docs/helm-redesign/` wherever they disagree.

- Design: [Figma file](https://www.figma.com/design/KeShKZXZszyaH0kSIVLcJU/helm.) (phone, iPad and Mac frames)
- Plan: [Helm rebuild plan](https://claude.ai/artifact/Pvg2wkeXbcwzAUUbtD4ZAr)
- Review of the design against the code: [review](https://claude.ai/artifact/5hV8YGQawdTZh5XsMEd5ya)

## Rules for every task

- **Ryan approves each part from screenshots before it goes live.** Merging to `main` deploys to production, and that build runs any new migration.
- Phone first, then iPad and Mac. Check nothing scrolls sideways at 390, 834 and 1440 wide.
- The decisions below win over the mocks. The mocks win over older docs. Names, dates and messages in the mocks are samples.
- Task numbers are order, not size. "Needs" names what must be finished first; anything without it can run in parallel.
- Migrations are numbered. The latest is `0056_subtasks.sql`. Two agents must not take the same number.
- CI must be green: types, unit, API, database, build and browser tests at Mac and iPhone sizes. Don't skip a test to get there.
- Preview deployments don't run migrations, so a page that needs a new column fails there.

## Done and live

| What | Pull request |
| --- | --- |
| Part 1: Today, the slide-out menu, the Ask Helm bar, the Teamwork group with Move and Remove, a record of moves (migration 0055) | 110 |
| Part 2: Tasks grouped by area, one tag per task, subtasks with their own dates (migration 0056) | 111 |
| The art credit on Today: artist, date, museum and story for each picture | 112 |


## Written, not live

These are the commits in the draft pull request that carries this file.

### Shorter calendar on Today

Finished and tested. **Waiting for Ryan's approval to go live.** Today lists only meetings and timed events, leaves out all-day entries, working locations and declined invitations, and has Hide and Show, remembered on each device. It needs nothing else in this pull request and can ship alone.

### iPhone app (Capacitor)

Started, not finished. **It has never been compiled in Xcode or run on an iPhone.**

What exists:

- `scripts/build-app.mjs` exports the pages as plain files from a copy in `.app-build/`. `capacitor.config.json` and `ios/` hold the Xcode project. Bundle id: `app.holdthehelm.ios`.
- `lib/app-shell.ts` (`IN_APP`, and `api()` around every `/api` path), `lib/supabase/client.ts` (session in the app's storage), `components/app-guard.tsx` (signed-out visitors go to sign-in).
- `lib/app-native.ts`: Google sign-in in Safari's sheet, Apple notification permission, and the test notification.
- `api/index.py`: only `capacitor://localhost` may call the API from another address, and `POST /api/push/apple/test` sends one fixed notification.

Checked: unit and API tests, and the exported pages in a phone-sized Chromium with a test password account. Signed-out goes to sign-in, Today loads, the session survives a relaunch, and Tasks opens. The calendar response was faked in that check.

Not checked: Xcode build, Google sign-in in the app, a real Apple notification, and the full browser tests for the website with these changes (CI runs them on the pull request).

## Left to do

### A. Finish the iPhone test app

Goal: sign in, see Today and receive one Apple notification on Ryan's iPhone. Do this before section B: it settles how pages load and sign in for the later parts.

- [ ] **A1. Settings only Ryan can change.** In Supabase, Authentication, URL Configuration, add the redirect `app.holdthehelm.ios://auth/callback`. In the Apple Developer account, create a notification key (APNs) and put `APNS_KEY`, `APNS_KEY_ID` and `APNS_TEAM_ID` in Vercel. Keys never go in the repo or a chat.
- [ ] **A2. Check the Mac.** Capacitor 9 needs Xcode 27 or later and Node 24 or later. Neither version is confirmed yet.
- [ ] **A3. Put the API change live.** The app calls the live API, which must allow `capacitor://localhost` first. Needs Ryan's approval, because it changes production.
- [ ] **A4. Build and run.** Needs A2. Put the three `NEXT_PUBLIC_` values from `.env.example` in `.env.app`, then run `npm ci`, `node scripts/build-app.mjs`, `npx cap sync ios` and `npx cap open ios`. Choose the team under Signing & Capabilities.
- [ ] **A5. Test on the iPhone.** Needs A1, A3 and A4. Sign in with Google, see calendar events on Today, close and reopen while still signed in, and get the test notification from the bell on a page other than Today.
- [ ] **A6. Fix what the iPhone shows.** Check safe areas, the keyboard over the Ask Helm bar, the microphone and photos.

### B. Real iPhone app, after the test works

- [ ] **B1. Pages with an id in their address** (project, goal, area, role, discipline). They are left out of the app today, so those links don't work there. Choose one approach, such as `?id=` addresses.
- [ ] **B2. Real reminders through Apple.** Needs a table of devices, and `/api/push/reminders` sending to both the web and Apple. Avoid sending the same reminder twice to one iPhone.
- [ ] **B3. Links from notifications** open the right page.
- [ ] **B4. Web addresses in settings.** Coach sharing, Claude and Capture settings build links from the page's own address, which is wrong inside the app.
- [ ] **B5. Security pass.** Move the session from app preferences to the iOS Keychain, and give the bundled pages the content security policy the website sends.
- [ ] **B6. Share into Helm, and Home Screen widgets.** Both need native Swift extensions.
- [ ] **B7. TestFlight or App Store.** TestFlight builds stop working after 90 days. The app icon is enlarged from 512 pixels and needs a proper 1024 pixel one.
- [ ] **B8. Apple Watch**, later, in SwiftUI.

### C. Part 3: Ask Helm

The largest part. Today the chat only answers questions and forgets them when closed (`components/ask-helm.tsx`, `lib/helm-chat.ts`, `POST /api/ai/ask`).

- [ ] **C1. Save every chat.** One running chat for the day, stored so Helm can learn from it later. New migration.
- [ ] **C2. Let the chat change tasks.** Needs C1. Small changes happen at once with Undo. Deleting, or changing several tasks, asks first.
- [ ] **C3. Replan my day.** Needs C2. Helm proposes an order and dates for tasks and never moves events. Ryan approves it.
- [ ] **C4. Voice.** Keep the cleanup, with Show original. Nothing sends until he taps send.
- [ ] **C5. AI model in Settings.** Pick from a list, on the existing Vercel AI Gateway key. Models are set by environment variables today (`TASK_MODELS` in `api/index.py`).

### D. Part 4: Morning

- [ ] **D1. Five steps in order:** Life plan, Financial vision, Core 4 review, Devotional, Personal development. Keep the swipe-through cards in the new style for the Life plan (purpose, value, three resolutions); the financial and Core 4 cards move to their own steps. The prompt is "How does this apply to me?".
- [ ] **D2. Personal development** is a check-off in the morning. Its three questions are answered in the evening review.
- [ ] **D3. Morning preview.** Helm picks up to four tasks for Up next, and Ryan can swap them.
- [ ] **D4. Daily brief.** Helm writes it. It replaces the count line on Today's photo card. Ryan was told this was assumed and has not objected.
- [ ] **D5. Open story.** A full-screen swipe through the day: focus, brief, Up next. The focus can be edited there. Not drawn in Figma. Needs D3 and D4.
- [ ] **D6.** Point Today's play button at the new morning; it opens the old steps now. Needs D1.

### E. Part 5: Wrap, Daily review and days off

- [ ] **E1. Wrap at 4 PM on weekdays,** in three steps: what got done and what is left, clear the Teamwork group, choose tomorrow's first focus. Helm suggests a day for each unfinished task; Ryan approves all in one tap or edits.
- [ ] **E2. Daily review in the evening,** with its own reminder: Core 4 ratings out of 5, the value check, a win, the three personal development questions, and Tonight, which Helm writes from the evening calendar and Ryan can edit. The reminder time is not chosen.
- [ ] **E3. The day's total** is tasks finished, plus tasks moved to Teamwork, plus disciplines. Events don't count.
- [ ] **E4. Days off.** Ryan sets a day or a range, and Helm asks "Day off?" when the calendar shows a holiday or vacation. No Teamwork and no wrap on weekends or days off; the review stays.

### F. Part 6: Projects and Life Plan

- [ ] **F1. Projects:** two tabs, Ideas & batches and Timeline, replacing the six steps. The goal box holds the result and its date.
- [ ] **F2. Life Plan page:** Ryan's own areas, plus Financial vision and Personal development cards.

### G. Part 7: remaining pages

- [ ] **G1. Events:** upcoming Google Calendar by day, view only. Shows every event, all-day ones too, because the shorter list applies to Today.
- [ ] **G2. Discuss:** a saved back-and-forth conversation for each topic. Needs C1.
- [ ] **G3. Disciplines, Celebrate, Notebooks and Weekly review** in the new style. Disciplines and Celebrate stay in the menu.
- [ ] **G4. Settings:** every connection in one place, including the AI model (C5) and Claude. GitHub is left out for now.
- [ ] **G5. Open more of Helm to Claude** through the existing MCP server, covering chats, subtasks, reviews and days off. Needs the parts it exposes.
- [ ] **G6. Clean up:** remove the old morning, wrap and project steps, and refresh `README.md` and `HANDOFF.md`. Do this last.

### H. Small things and checks

- [ ] **H1.** Move a task with subtasks to the real Teamwork once. That has only been tested against a stand-in.
- [ ] **H2.** Choose more pictures for Today from the photo samples. Confirm the rights to each one before using it.
- [ ] **H3.** Check on the iPhone that tapping a field no longer zooms the page (pull request 108).
- [ ] **H4.** Decide on the old open pull requests: 12 and 22 are earlier workflow designs, and 66 to 69, 71 to 73 and 109 are library updates.

## Decisions that apply everywhere

- Today is the home page. Tasks is the full list. The Ask Helm bar is on every main page, and its plus adds a photo or a plain task.
- The circle always means done. Teamwork items have a separate Move button. A moved item lives only in Teamwork, and Helm keeps a record.
- The Teamwork group shows everything waiting to move, whatever its date, on weekdays only. Helm sorts work captures into it, and one tap corrects a mistake.
- A subtask follows its task's day unless it has its own date; then it shows on Today by itself. Tasks without an area go in General.
- Tags are facts Helm already has (project, batch, time). There are no user-made tags.
- Today's photo card shows the focus chosen in the last wrap. Tap to change it. Helm suggests one when it is empty.
- The main blue is `#1765C0`. The compass wheel is the mark inside the app; the sailor is the app icon and on sign-in.
- Real classical art for historical figures, generated scenes for the rest, under the blue overlay, each with its credit.
