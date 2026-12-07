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
  /** Place within its chunk in the project's order of operations (1, 2, ...); null until sequenced. */
  seq?: number | null;
  /** The action (same project) that has to be done first. */
  waits_on?: string | null;
  est_min?: number | null;
  /** The day this task was picked as one of Today's three, and its place (1-3). */
  picked_for?: string | null;
  pick_rank?: number | null;
  /** Parked on purpose in Someday / Maybe; only counts while the task has no day or block. */
  someday?: boolean;
  /** Place in "My order" (Review step 4), set by dragging; null until moved. */
  inbox_sort?: number | null;
  /** How many files are attached (kept by the database). */
  attachment_count?: number;
  done_at: string | null;
  created_at: string;
};

/** When the morning and evening prompts arrive (local time, HH:MM[:SS]) and whether they are on. */
export type UserSettings = { user_id: string; daily_prompts: boolean; morning_time: string; evening_time: string; needs_push?: boolean };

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
};

export type ChunkOrder = { name: string; why?: string };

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
};
export type DisciplineCheck = { id: string; discipline_id: string; day: string; status: "done" | "excused" };
export type TriageProfile = {
  id: string;
  version: number;
  rules: string[];
  status: "draft" | "approved" | "discarded";
  source: "auto" | "edited";
  decisions: number;
  created_at: string;
  approved_at: string | null;
};

/** One logged Organize decision: Helm's guess and what was applied (names, as the model reads them). */
export type TriageDecision = { type?: string; area?: string | null; target?: string | null; est_min?: number | null };
export type TriageFeedback = { id: string; title: string; suggested: TriageDecision; chosen: TriageDecision; edited: boolean; created_at: string };

/** Settings → Instructions / Context: what every Helm AI call reads (see guidance_block in api/index.py). */
/** A personal token the Apple Shortcut uses to add to the Inbox. Only its hash is stored. */
export type CaptureToken = { id: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export type HelmContext = { id: string; kind: "instructions" | "doc"; title: string; body: string; enabled: boolean; created_at: string; updated_at: string };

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

/** Teamwork connection for the work brief. The API key never reaches the browser. */
export type WorkBriefSettings = {
  user_id: string; site: string; teamwork_user_id: number; teamwork_name: string | null;
  enabled: boolean; created_at: string; updated_at: string;
};
export type BriefTask = { id: number; name: string; due: string; when: "overdue" | "today" | "upcoming"; project: string | null; url: string };
export type BriefMention = { id: string; kind: "comment" | "message"; from: string; on: string | null; project: string | null; at: string | null; text: string; url: string };
export type DailyBrief = {
  id: string; day: string; source: "teamwork"; summary: string; tasks: BriefTask[]; mentions: BriefMention[];
  error: string | null; created_at: string;
};
