export type AreaColor = "amber" | "terra" | "coral" | "teal" | "ink";
export const AREA_COLORS: AreaColor[] = ["amber", "terra", "coral", "teal", "ink"];

export type Area = { id: string; name: string; icon: string; color: AreaColor; sort: number; context: string | null };
export type AreaRole = { id: string; area_id: string; name: string; icon: string; sort: number };

export type Repeat = "never" | "daily" | "weekdays" | "weekly" | "biweekly" | "monthly" | "days";

export type Item = {
  id: string;
  title: string;
  notes: string | null;
  /** Where a capture came from when it wasn't typed in Helm, e.g. "Apple Watch" (the Shortcut's device). */
  source?: string | null;
  area_id: string | null;
  project_id: string | null;
  goal_id: string | null;
  /** The role (within the task's area) this task serves, or null. */
  role_id: string | null;
  /** The chunk label Helm grouped this project action under, for batching related ones. */
  chunk?: string | null;
  /** The day-to-day batch (Home & Errands, Family…) a task outside a project sits in (0050). */
  batch_id?: string | null;
  /** Work (goes to Teamwork) or personal; set while batching (0046). */
  work?: boolean;
  /** The milestone (of its goal) this action moves forward, or null. */
  milestone_id?: string | null;
  block_id: string | null;
  due_date: string | null; // YYYY-MM-DD
  due_time: string | null; // Local clock time, HH:MM[:SS]
  /** due_date is the last day of a planned week or month, not a day ("This week"). */
  due_window?: "week" | "month" | null;
  repeat: Repeat;
  repeat_days: number[] | null; // 0 = Sunday
  leverage: string | null; // who or what can help
  priority: number | null;
  must: boolean;
  /** On the project's Maybe shelf: kept, but out of the plan's order. */
  maybe?: boolean;
  /** Captured as an idea on a project, not yet called Must or Maybe (0053); off every task list. */
  idea?: boolean;
  /** His words before the idea was sharpened into an action. */
  idea_from?: string | null;
  /** The action's details from Sharpen (0053). */
  spec?: ActionSpec;
  /** Place within its chunk in the project's order of operations (1, 2, ...); null until sequenced. */
  seq?: number | null;
  /** The action (same project) that has to be done first. */
  waits_on?: string | null;
  est_min?: number | null;
  /** The day this task was picked as one of Today's top 3, and its place (1-3). */
  picked_for?: string | null;
  pick_rank?: number | null;
  /** Parked on purpose in Someday / Maybe; only counts while the task has no day or block. */
  someday?: boolean;
  /** Place in "My order" (Review step 4), set by dragging; null until moved. */
  inbox_sort?: number | null;
  /** How many files are attached (kept by the database). */
  attachment_count?: number;
  /** The main task this is a subtask of (0056). With no date of its own it follows that task's day. */
  parent_id?: string | null;
  done_at: string | null;
  created_at: string;
};

/** A day-to-day grouping of loose personal tasks on the Tasks page (not a project). */
export type TaskBatch = {
  id: string;
  name: string;
  subtitle: string | null;
  /** #RRGGBB */
  color: string;
  sort_order: number;
  is_default: boolean;
  created_at: string;
};

/** When the morning and evening prompts arrive (local time, HH:MM[:SS]) and whether they are on. */
export type UserSettings = {
  user_id: string; daily_prompts: boolean; morning_time: string; evening_time: string; review_time?: string; needs_push?: boolean;
  /** His weekday first focus block, shown in Start the day. */
  first_focus?: string;
  /** Selected AI Gateway model id for Ask Helm (C5). */
  ai_model?: string | null;
};

export type Part = "morning" | "afternoon" | "evening";

export type Block = {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  part_of_day: Part;
  length_min: number;
  start_time: string | null; // "HH:MM:SS" when pinned
  area_id: string | null;
  project_id: string | null;
  rule_id: string | null;
  gcal_event_id: string | null;
  /** The Google event ("<calendar id>:<event id>") this slot took over; Helm hides that event. */
  source_event_id?: string | null;
  /** Plan the week: work or personal time (0046). */
  kind?: "work" | "personal" | null;
};

export type CalendarHide = {
  id: string;
  scope: "event" | "series" | "calendar";
  key: string;
  label: string | null;
};

export type ProjectStatus = "active" | "paused" | "done";

export type Project = {
  id: string;
  area_id: string;
  title: string;
  purpose: string | null;
  /** The old Goal box text, kept as a record. The project's goal is its row in goals. */
  goal?: string | null;
  start_date: string | null;
  finish_date: string | null;
  created_at: string;
  status: ProjectStatus;
  /** Shown on the coach link (one private, view-only link for all shared projects). */
  coach_shared?: boolean;
  /** The approved order of the project's chunks, with Helm's one-line why for each; chunks not listed come after. */
  chunk_order?: ChunkOrder[];
  /** His answers to Helm's Break it down interview, fed to every later Helm call about the project. */
  brief?: BriefAnswer[];
  /** What he said about the project before Helm asked anything (voice or typing). */
  dump?: string | null;
  /** Lead measures for the result (4DX): short lines he can count weekly. */
  measures?: string[];
};

/** One part of a project (Break it down): its actions carry the same name in items.chunk. */
export type ChunkOrder = {
  name: string;
  /** Helm's one-line reason for its place in the order. */
  why?: string;
  /** What makes the part checkably finished. */
  done_when?: string;
  /** Names of earlier parts that must be done first. */
  waits_on?: string[];
  /** v2 (2026-12-16): what kind of part, and the slots that make it actionable. */
  kind?: PartKind;
  // practice: when (cadence/days/times_per_week, at, cue), how long, when it counts, bad-day version, if-then
  cadence?: Discipline["cadence"];
  days?: number[];
  times_per_week?: number;
  /** "HH:MM", 24h. */
  at?: string;
  cue?: string;
  minutes?: number;
  /** Counts as a routine after this many days in a row. */
  target_days?: number;
  smallest?: string;
  if_slips?: string;
  // milestone
  how_much?: string;
  then_next?: string;
  // rhythm (time with a person)
  how_often?: string;
  for_what?: string;
  /** The first physical step, one sitting, this week. */
  first_move?: string;
  /** Slots Helm suggested rather than took from his words (shown in blue until he edits them). */
  suggested?: string[];
  /** Questions for slots still empty ("Needs your answer"). */
  asks?: PartAsk[];
  /** The Discipline made from this practice. */
  discipline_id?: string;
};

export type PartKind = "practice" | "milestone" | "rhythm" | "open";

/** What kind of action an idea became: done once, done again and again, finished in pieces, or time with a person. */
export type ActionKind = "once" | "practice" | "milestone" | "rhythm";

/**
 * A sharpened action's details, beyond what Item already holds (repeat/repeat_days = how often, est_min = how
 * long). Empty fields with an ask are questions for him ("Needs your answer"), never guesses.
 */
export type ActionSpec = {
  kind?: ActionKind;
  /** "HH:MM": the time of day it happens; becomes the task's due_time once it has a date. */
  at?: string;
  cue?: string;
  target_days?: number;
  smallest?: string;
  if_slips?: string;
  done_when?: string;
  then_next?: string;
  how_often?: string;
  for_what?: string;
  first_move?: string;
  discipline_id?: string;
  asks?: PartAsk[];
};
export type PartAsk = { field: string; question: string; options: string[] };

export type BriefAnswer = { q: string; a: string };

export type Goal = {
  id: string;
  area_id: string;
  project_id: string | null;
  /** The role (within the goal's area) this goal serves; new tasks under it start with it. */
  role_id: string | null;
  goal: string; // what do I want?
  purpose: string | null; // why do I want it?
  target_date: string | null;
  /** When work on the goal began; pacing runs from here to target_date. */
  start_date: string;
  /** Actions per week, or null when the weekly rhythm is off (the default). */
  weekly_target: number | null;
  status: "active" | "done" | "dropped";
  /** When "Keep" was last pressed on it as an idle goal in the weekly review; restarts the idle clock. */
  idle_kept_at?: string | null;
};

export type Milestone = {
  id: string;
  goal_id: string;
  title: string;
  sort: number;
  due_date: string | null;
  done_at: string | null;
};

export type WeekFreeze = { id: string; goal_id: string; week_start: string };

export type Completion = { id: string; item_id: string | null; goal_id: string | null; project_id: string | null; role_id: string | null; area_id: string | null; completed_at: string };

/** The goal milestones and a weekly rhythm hang off. `noun` is how the page talks about it. */
export type PaceOwner = { goalId: string; noun: "project" | "goal"; start: string; target: string | null; weeklyTarget: number | null };

export type Capture = {
  id: string;
  project_id: string | null;
  kind: "idea" | "communication";
  text: string;
};

export type ScheduleRule = {
  id: string;
  project_id: string;
  name: string;
  days: number[]; // 0 = Sunday
  part_of_day: Part;
  length_min: number;
  pinned_time: string | null;
};
export type AreaFocus = {
  id: string;
  area_id: string;
  body: string; // rich text (HTML)
  started_on: string;
  ended_on: string | null; // null = current
};

export type FocusNote = { id: string; focus_id: string; body: string; created_at: string };

export type NoteKind = "note" | "quote" | "reflection" | "recording";

export type Note = {
  id: string;
  title: string;
  body: string;
  kind: NoteKind;
  area_id: string | null;
  image_url: string | null;
  /** Where it came from when it wasn't written in Helm, e.g. "Claude" or "Plaud". */
  source?: string | null;
  linked_note_ids: string[];
  /** Which notebook it is in; null = Other notes. */
  notebook_id?: string | null;
  /** A dated notebook entry (Devotional, Coaching, ...). */
  entry_date?: string | null;
  /** Answers to the notebook's prompts, as the prompts were when written. */
  fields?: NoteField[];
  /** The conversation with Helm behind this entry (Devotional, Personal development; 0063). */
  chat?: ReflectionTurn[];
  created_at: string;
  updated_at: string;
};

export type NoteField = { q: string; a: string };

/** One line of a notebook conversation. `q` is the prompt being discussed; "saved" marks when he saved the entry. */
export type ReflectionTurn = { role: "helm" | "me" | "saved"; text: string; q?: string };

export type NotebookKey = "devotional" | "growth" | "coaching" | "sunday";

export type Notebook = {
  id: string;
  key: NotebookKey | null;
  name: string;
  icon: string;
  prompts: string[];
  /** Helm's AI may read it (About me "Lately"). */
  ai_read: boolean;
  /** Helm looks for commitments in its entries (Coaching). */
  find_commitments: boolean;
  /** Entries open on a full-screen Pencil page (Sunday, 0054). */
  ink: boolean;
  sort: number;
  created_at: string;
  updated_at: string;
};

export type LifePlanDoc = {
  id: string;
  slug: "resolutions" | "think_and_grow_rich" | string;
  title: string;
  body: string;
  updated_at: string;
};

export type GoalActivity = { goal_id: string; last_done_at: string };
export type Review = { id: string; week_start: string; summary: string | null; notes: string | null };

export type Discipline = {
  id: string;
  area_id: string | null;
  role_id: string | null;
  name: string;
  icon: string;
  cadence: "daily" | "weekdays" | "days" | "weekly";
  days: number[] | null; // 0 = Sunday
  times_per_week: number | null;
  smallest: string | null;
  why: string | null;
  start_date: string;
  sort: number;
  archived_at: string | null;
  created_at: string;
  /** Counts as a routine after this many days in a row (Break it down). */
  target_days?: number | null;
  /** The project it was made from (Break it down). */
  project_id?: string | null;
};
export type DisciplineCheck = { id: string; discipline_id: string; day: string; status: "done" | "excused" };

/** Settings → Instructions / Context: what every Helm AI call reads (see guidance_block in api/index.py). */
/** A personal token the Apple Shortcut uses to add to the Inbox. Only its hash is stored. */
export type CaptureToken = { id: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export type AboutSection = "who" | "matters" | "work" | "lately";

export type HelmContext = {
  id: string; kind: "instructions" | "doc" | "about"; title: string; body: string; enabled: boolean; created_at: string; updated_at: string;
  /** About me only: which section, Helm's waiting draft, and when it was drafted / approved. */
  section?: AboutSection | null; draft?: string | null; drafted_at?: string | null; approved_at?: string | null;
};

/** A file attached to a task; the file is in the private "attachments" storage bucket at `path`. */
export type Attachment = {
  id: string;
  item_id: string;
  path: string;
  name: string;
  mime: string;
  size: number;
  created_at: string;
};

/** Teamwork connection (table work_brief_settings). The API key never reaches the browser. */
export type TeamworkConnection = {
  user_id: string; site: string; teamwork_user_id: number; teamwork_name: string | null;
  enabled: boolean; created_at: string; updated_at: string;
};

/** One of his values, with what living it looks like on an ordinary day. */
export type LifeValue = { id: string; name: string; looks_like: string; sort: number };

/** A Life Plan deck card (one idea, Stories-style), drafted by Helm from his documents and edited by him. */
export type DeckCard = {
  id: string;
  kind: "mission" | "resolution" | "financial";
  title: string;
  body: string;
  sort: number;
  /** ♥: on "Lines that hit". */
  saved_at: string | null;
  /** Resolutions rotate; the ones shown longest ago come next. */
  last_shown: string | null;
};

export type StartStep = "life_plan" | "financial" | "core4" | "devotional" | "personal_dev" | "growth" | "review";

/** One day's Start the day / End the day record. */
export type DayCheckin = {
  id: string;
  day: string;
  deck_read_at: string | null;
  start_done: StartStep[];
  value_id: string | null;
  value_lived: "no" | "some" | "yes" | null;
  value_note: string | null;
  /** area id -> 1..3 (legacy) or 1..5 (Part 5 Daily review, rating_scale = 5) */
  area_ratings: Record<string, number>;
  /** 3 for legacy check-ins, 5 for Part 5 Daily review ratings out of 5. */
  rating_scale?: 3 | 5;
  closed_at: string | null;
  /** When the 4 PM Workday wrap finished (Part 5, 0060). */
  wrapped_at?: string | null;
  /** Daily review win to celebrate (Part 5, 0060). */
  win_text?: string | null;
  /** Helm-written Tonight line from evening calendar, editable (Part 5, 0060). */
  tonight_note?: string | null;
  /** True when Ryan dismissed a calendar-detected "Day off?" banner for this day (Part 5, 0060). */
  day_off_dismissed?: boolean;
  /** The hub's one-line Focus for the Day. */
  daily_focus?: string | null;
  /** Helm-written daily brief for Today's hero card and Morning preview (Part 4, 0059). */
  daily_brief?: string | null;
  /** Up to 4 task ids picked for Up next in Morning preview / Open story (Part 4, 0059). */
  up_next_ids?: string[];
  /** Morning check-off for Personal development (Part 4, 0059). */
  personal_dev_done?: boolean;
  /** When the 5-step Morning ritual was finished (Part 4, 0059). */
  morning_completed_at?: string | null;
};

/** A single day or date range off work (Part 5, 0060). No Teamwork or Wrap; Daily review stays. */
export type DayOff = {
  id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  label: string;
  created_at: string;
};

/** Record of a task moved to Teamwork (0055), counted in E3's day total. */
export type TeamworkMove = {
  id: string;
  title: string;
  project: string | null;
  tasklist: string | null;
  url: string | null;
  moved_at: string;
};

/** A Teamwork task planned into one of his work blocks (Plan the week). Teamwork itself is not changed. */
export type PlannedTeamwork = {
  id: string; teamwork_task_id: number; block_id: string; name: string; project: string; est_min: number | null; url: string;
};

/** One handwritten stroke in page units (a page is INK_PAGE_W x INK_PAGE_H). p = [x, y, pressure, x, y, pressure, …]. */
export type InkStroke = { c: string; w: number; h?: boolean; p: number[] };
export type InkPage = { strokes: InkStroke[] };

// --- Ask Helm saved chat, actions, proposals & AI models (Part 3, 0058) -----------------------------

export type ChatAction = {
  kind: "created" | "updated" | "completed" | "deleted";
  item_id: string;
  title: string;
  subtitle?: string;
  before?: Record<string, unknown>;
  undone?: boolean;
};

export type ChatThread = {
  id: string;
  kind: "daily" | "topic";
  day: string | null;
  title: string;
  project_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ChatMessageRecord = {
  id: string;
  thread_id?: string;
  role: "user" | "assistant";
  content: string;
  original_transcript?: string | null;
  actions?: ChatAction[];
  model?: string | null;
  created_at?: string;
};

export type ChatProposal = {
  id: string;
  thread_id: string;
  message_id: string | null;
  kind: "delete_task" | "bulk_update" | "replan_day";
  title: string;
  summary: string;
  operations: Record<string, unknown>[];
  status: "pending" | "approved" | "cancelled";
  resolved_at: string | null;
  created_at: string;
};

export type AiModelOption = {
  id: string;
  label: string;
  provider: string;
  note: string;
};
