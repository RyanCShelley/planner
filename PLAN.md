# helm. simplify plan

Ryan's decisions, the order of work and what each build needs. Written 2026-12-26.

**This branch (`helm-plan`) never merges.** It holds this plan and the clickable mockups, which use sample content.

## How to use this

- Each piece is built in its own chat, on its own branch from `origin/main`, with one pull request.
- Read the plan from any branch: `git fetch origin && git show origin/helm-plan:PLAN.md`. Mockup code: `git show "origin/helm-plan:app/brand/next/[screen]/cards.tsx"`. Phone screenshots: `plan/screens/`.
- Build only your piece. If something outside it needs changing, say so in the pull request.
- **Ryan approves every merge.** Nothing goes live without his OK. Merging to `main` deploys to production and runs new migrations.
- The mockups show the look and the flow. They are not production code: rebuild with the app's own components, data and accessibility.
- Decisions change in the planning chat, [App Review and iOS Prep](https://plrs.sh/workspaces/workspace_98ceaddd-50a3-4191-8a4e-86448d200e61/sessions/session_b3a91fa6-ebbb-4723-b9a5-169c337e10ed?orgId=org_personal_7bf14a6edc513af1), and are then written here.

## Order and status

| # | Piece | Status |
|---|---|---|
| 1 | Clear-out: Celebrate gone, "helm." name, calendar switches | Live (PR #133) |
| 2 | Quick fixes: voice capture, no coral, open on Today | In review: PR #134, not merged |
| 3 | Tasks: dump, sort, catch repeats, photos and links | Approved to build after 2 |
| 4 | Cards, decks and the morning ritual | Mockup ready. Decks and ritual controls need Ryan's review |
| 5 | Skipper: one assistant, talks out loud | Mockup ready |
| 6 | Projects: goals and the weekly check | Mockup ready |
| 7 | Before inviting other people | List below |
| 8 | iPhone app | Last, once the screens settle |

At most two builds run at once, because most pieces change Today. 3 and 4 can run side by side.

## Decisions that apply everywhere

- **Logo:** keep the current mark. The text is "helm.", lowercase with a period.
- **Colors:** mostly blues, greys, black and white. Yellow accents, but minimal. No coral, no purple, no extra greens or reds. The areas must not feel like different apps.
- **Simple and straightforward.** One focused action per page, few buttons, few options.
- **The app always opens on Today.**
- **A task never shows in more than one place.**
- **Core 4 areas:** Faith, Fortitude, Family, Field & Function. Everything else is General.
- **Backgrounds:** a calm gradient by area for tasks and projects ("Calm and easy. Looks right."). Photos are for cards. Generated pictures may come later.
- **Assistant:** named Skipper. Use his whole logo, never cropped, and keep it small.

## 2. Quick fixes

**Voice capture isn't working** (Ryan, on his phone). Likely cause, not confirmed on a phone:
- `lib/integrations.ts` `transcribeAudio` always names the file `capture.webm`, but iPhone Safari records `audio/mp4`. `ai_transcribe` in `api/index.py` passes that name to the transcription service.
- Every failure shows the same message, and a missing `OPENAI_API_KEY` (503) looks identical to a bad recording.

Fix:
- Name the file by its real type, and have the server check the first bytes rather than trust the name (webm `1A 45 DF A3`, mp4 `ftyp` at byte 4, `OggS`, `RIFF`, `ID3`).
- Say what went wrong in plain words: no microphone permission, nothing heard, voice not set up, service down.
- If the OpenAI key is missing or fails, use transcription through Vercel AI Gateway, which the app already uses for text.
- Cover every recorder: `components/mic-button.tsx`, `voice-capture-sheet.tsx`, `capture-panel.tsx`, `rich-text.tsx`, and the devotional chat in `components/reflection/`.
- Losing a recording is the worst outcome. Keep it and offer "Try again".

**Remove coral and rust.** Family becomes blue `#5B93C7`. Late, delete and errors become dark gold `#755700` on `#FFF6D8`. Known places: `app/globals.css`, `lib/today-stories.ts`, `lib/palette.ts` and its test (saved `#D9683C` and `#A8481F` must translate too), `components/task-groups.tsx`, `plan-week.tsx`, `life-deck.tsx`, `batch-assistant-drawer.tsx`, `toast.tsx`, `app/(app)/actions/page.tsx`. Search for others. Late or delete must never rely on color alone.

**Always open on Today.** Opening already lands on `/helm`, but an installed app that iOS resumes stays on the last page. As an installed or native app, go to Today when he returns on a new day or after about 5 minutes away. Never override a notification or widget link (`components/app-guard.tsx`, `lib/app-native.ts`), never lose something half typed, and leave ordinary browser tabs alone.

## 3. Tasks

Tasks is where he dumps, captures and sorts. Today is where he checks off. Screens: `dump`, `sorted`, `photo-task`.

- One box to dump everything, typed or spoken, in any form. Skipper splits it up, groups it by area, adds a day if he mentions one, and catches repeats.
- Clear repeats are skipped and shown. If Skipper isn't sure, he asks "Same thing" or "Keep both".
- **Images, screenshots and links can be added while adding a task,** including by pasting. If it isn't clear which task one belongs to, ask.
- Swipe right sends a task to Today, left deletes it. Both have Undo, and both need a way that isn't a swipe.
- Keep Search and one area tag. No tiles, My Lists, Flagged, Urgent, Start buttons or checkboxes here. Finished tasks are found through search.
- Goal actions never show here.
- Today: attachments only exist after a task is made (`lib/attachments.ts`, `components/attachments.tsx`, table `item_attachments`), there is no link type, and `add-task-dialog.tsx` has none.
- If sorting fails, his text must still be there.

## 4. Cards, decks and the morning ritual

Screens: `lock`, `ritual1`, `core4`, `today`, `reader`, `edit2`, `decks`, `new-deck`, `deck`, `order`, `read-deck`, `deck-settings`, `settings`, `life-plan`. Ryan on the first version: "They are ok. But I want control over them."

**Cards**
- A dark photo with his words centered, in varied lettering. No icons or labels. Share and heart.
- On each card he controls the words, the verse or name, the photo (library or his own), how dark it is, the lettering, whether it shows on Today, and deleting it.
- He sees the finished card while he edits it.

**Decks** (Ryan, 2026-12-26: "I also want to create full decks for my resolutions and other quotes I want to read.")
- A deck is a named set of cards in his order, such as Resolutions or Quotes. He can make as many as he wants, rename them and delete them.
- He reads a deck full screen from the first card to the last, and can see where he is in it.
- He can build a full deck quickly by pasting a list, one quote per line, with the name after a dash. Each line becomes a card with a photo and lettering he can change.
- He can put cards in any order and move a card to another deck.
- In the mockup, "Decks" replaces "Life plan" in the menu (Ryan has not confirmed this).
- The Life plan is a deck too, with its chapters, and can be read in full without entering an edit mode.
- His existing resolutions, mission and financial cards move in with nothing lost.

**Morning ritual**
- Today stays locked until the ritual is done. One big "Start morning ritual" button. Tasks and other pages stay reachable from the menu.
- He controls the ritual: which steps are in it, their order, which decks he reads, how many cards from each, and which days it runs.
- In the mockup these controls are in Settings, and each deck can also be switched on from its own page. Cards a day: 1, 3 or all. Fewer than all must rotate, so he sees every card over time.
- On a day the ritual is off, Today is simply open.
- An outage, no connection or a failed save must never lock him out.
- Steps in the live app now: Life plan, financial, Core 4, devotional, personal growth (`components/morning/morning-ritual.tsx`). A small text button in `components/today/stories-strip.tsx` opens it.

**Data:** `deck_cards` (migration 0045) holds kind, title, body, sort, `saved_at` and `last_shown`. It has no deck, photo, lettering, darkness or Today setting. `components/deck-editor.tsx` edits words only. Resolutions rotate three a day today (`lib/deck.ts`).

## 5. Skipper

Screens: `skipper`, `talk`. Replaces "Ask Helm" and "Pilot & Navigator".

- One assistant with one conversation, like Dot or Duet. He picks the model himself by how hard the question is. No model picker.
- He shows what he will change, then Ryan chooses "Do it" or "Leave it". Undo after.
- **Talk out loud:** Ryan speaks and Skipper talks back, in Skipper and in the devotional chat. The devotional chat itself is good, so keep it.
- Vercel AI Gateway now offers live voice. List prices read 2026-12-26: `openai/gpt-live-1` about $0.05 a minute, `meta/muse-realtime-voice-1.0` about $0.02 a minute. Check them again before building. It needs a short-lived key made by the server, a WebSocket, and the gateway added to `connect-src` in `next.config.ts`.
- He should not take up much of the screen.

## 6. Projects

Screen: `projects`.

- Projects belong to a Core 4 area, and the goal lives inside the project. Example: Spiritual growth, "Read Acts by the end of January".
- Each has a result, a why and an optional date, this week's actions with **no limit**, and a log of past weeks.
- Weekly check, one project at a time. Unfinished actions don't roll over. The app never writes his actions for him.
- No subtasks, priorities, tags or timelines.
- If he types something daily, offer to make it a discipline.
- This week's goal actions show in Projects and on Today, never in Tasks.

## 7. Before inviting other people

1. Reminders and "today" on the server always use New York time.
2. Someone without an invite is returned to sign-in with no explanation.
3. The notification bell is hidden on Today.
4. The Claude connector says "Helm is Ryan's personal planner."
5. Everyone shares one AI key: 30 requests a minute each, and no spending cap.

Everyday: the morning reminder says "Pick today's three" and opens Today, not the ritual (do this with piece 4). Events and Discuss have no links to them. The suggestion, not yet decided, is to remove Discuss and link Events from Today's calendar.

Bugs found while building piece 2 (reported in PR #134, not fixed there):
- Notes: leaving a note within about half a second of the last key can lose that last edit. Fix this one first, because it loses his words.
- Devotional: the day's entry is sometimes created twice the first time it opens.
- Sunday notebook: the page still says "Saved" for about a second after a new pen stroke, before that stroke is saved. This also makes its browser test fail on a slow machine.

Housekeeping: backups haven't been checked beyond Supabase defaults, README and HANDOFF are out of date, and old pull requests are open (8 from Dependabot, plus #22 and #12).

## Checks for every piece

- Types, unit tests, API tests and the Playwright tests at Mac and iPhone sizes.
- Before and after screenshots of each changed screen, in the pull request.
- Keyboard, screen reader names, readable contrast and no sideways scrolling.
- Say plainly what could not be tested, such as a real iPhone microphone.

## Mockups

- [Canvas with every screen from every round](https://plrs.sh/app/artifacts/wa_7dbcd1dd-d967-4ae8-a81c-dd2d1755a68b)
- Run them: check out this branch, then open `/brand/next/today`. Other screens: `decks`, `tasks`, `projects`, `project`, `check`, `skipper`, `talk`, `life-plan`, `settings`.
- Card photos are public domain or CC0, listed in `public/brand/cards/credits.json`.
