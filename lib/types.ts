export type AreaColor = "amber" | "terra" | "coral" | "teal" | "ink";
export const AREA_COLORS: AreaColor[] = ["amber", "terra", "coral", "teal", "ink"];

export type Area = { id: string; name: string; icon: string; color: AreaColor; sort: number; context: string | null };
export type AreaRole = { id: string; area_id: string; name: string; sort: number };

export type Repeat = "never" | "daily" | "weekdays" | "weekly" | "biweekly" | "monthly" | "days";

export type Item = {
  id: string;
  title: string;
  notes: string | null;
  area_id: string | null;
  project_id: string | null;
  goal_id: string | null;
  block_id: string | null;
  due_date: string | null; // YYYY-MM-DD
  due_time: string | null; // Local clock time, HH:MM[:SS]
  repeat: Repeat;
  repeat_days: number[] | null; // 0 = Sunday
  leverage: string | null; // who or what can help
  priority: number | null;
  must: boolean;
  est_min?: number | null;
  done_at: string | null;
  created_at: string;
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
};

export type ProjectStatus = "active" | "paused" | "done";

export type Project = {
  id: string;
  area_id: string;
  title: string;
  purpose: string | null;
  goal?: string | null;
  start_date: string | null;
  finish_date: string | null;
  /** Actions per week, or null when the weekly rhythm is off (the default). */
  weekly_target: number | null;
  created_at: string;
  status: ProjectStatus;
};

export type Goal = {
  id: string;
  area_id: string;
  project_id: string | null;
  goal: string; // what do I want?
  purpose: string | null; // why do I want it?
  target_date: string | null;
  /** When work on the goal began; pacing runs from here to target_date. */
  start_date: string;
  /** Actions per week, or null when the weekly rhythm is off (the default). */
  weekly_target: number | null;
  status: "active" | "done" | "dropped";
};

export type Milestone = {
  id: string;
  project_id: string | null;
  goal_id: string | null;
  title: string;
  sort: number;
  due_date: string | null;
  done_at: string | null;
};

export type WeekFreeze = { id: string; project_id: string | null; goal_id: string | null; week_start: string };

export type Completion = { id: string; item_id: string | null; goal_id: string | null; project_id: string | null; area_id: string | null; completed_at: string };

/** What milestones and a weekly rhythm hang off: a project (where Ryan plans) or a goal. */
export type PaceOwner = { kind: "project" | "goal"; id: string; start: string; target: string | null; weeklyTarget: number | null };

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

export type NoteKind = "note" | "quote" | "reflection";

export type Note = {
  id: string;
  title: string;
  body: string;
  kind: NoteKind;
  area_id: string | null;
  image_url: string | null;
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
