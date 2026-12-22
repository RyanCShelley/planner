"use client";

import { createClient } from "./supabase/client";

/** One project as the coach page and the PDF show it: no notes, nothing from other projects. */
export type ReportProject = {
  id: string;
  title: string;
  purpose: string | null; // rich text (HTML), shown as plain paragraphs
  status: "active" | "paused" | "done";
  start_date: string | null;
  finish_date: string | null;
  created_at: string;
  area: string | null;
  goal: { goal: string; start_date: string; weekly_target: number | null } | null;
  milestones: { id: string; title: string; due_date: string | null; done_at: string | null }[];
  actions: { id: string; title: string; chunk: string | null; milestone_id: string | null; due_date: string | null; due_window: "week" | "month" | null; done_at: string | null }[];
  /** Completions in about the last five weeks, for "done lately" and the weekly rhythm. */
  completions: { title: string | null; completed_at: string }[];
  freezes: string[];
};

export type CoachView = { expires_at: string; projects: ReportProject[] };

/** The coach's view through the link (no sign-in). Null when the link is unknown, expired or revoked. */
export async function loadCoachView(token: string): Promise<CoachView | null> {
  const { data, error } = await createClient().rpc("coach_view", { link_token: token });
  if (error) throw new Error(error.message);
  return (data as CoachView | null) ?? null;
}

/** The same shape for one of the signed-in user's own projects (the PDF export). */
export async function loadOwnReport(projectId: string): Promise<ReportProject | null> {
  const db = createClient();
  const since = new Date(Date.now() - 36 * 86_400_000).toISOString();
  const [{ data: p }, { data: goals }, { data: items }, { data: done }] = await Promise.all([
    db.from("projects").select("id,title,purpose,status,start_date,finish_date,created_at,areas(name)").eq("id", projectId).maybeSingle(),
    db.from("goals").select("id,goal,start_date,weekly_target").eq("project_id", projectId).limit(1),
    db.from("items").select("id,title,chunk,milestone_id,due_date,due_window,done_at").eq("project_id", projectId).eq("idea", false).order("created_at"),
    db.from("item_completions").select("completed_at,items(title)").eq("project_id", projectId).gte("completed_at", since).order("completed_at"),
  ]);
  if (!p) return null;
  const goal = goals?.[0] ?? null;
  const [{ data: milestones }, { data: freezes }] = goal
    ? await Promise.all([
      db.from("milestones").select("id,title,due_date,done_at").eq("goal_id", goal.id).order("sort").order("created_at"),
      db.from("week_freezes").select("week_start").eq("goal_id", goal.id),
    ])
    : [{ data: [] }, { data: [] }];
  const area = (p as unknown as { areas: { name: string } | null }).areas;
  return {
    ...(p as unknown as Omit<ReportProject, "area" | "goal" | "milestones" | "actions" | "completions" | "freezes">),
    area: area?.name ?? null,
    goal: goal && { goal: goal.goal, start_date: goal.start_date, weekly_target: goal.weekly_target },
    milestones: (milestones ?? []) as ReportProject["milestones"],
    actions: (items ?? []) as ReportProject["actions"],
    completions: ((done ?? []) as unknown as { completed_at: string; items: { title: string } | null }[])
      .map((c) => ({ title: c.items?.title ?? null, completed_at: c.completed_at })),
    freezes: ((freezes ?? []) as { week_start: string }[]).map((f) => f.week_start),
  };
}

/** Rich text as plain paragraphs, so shared pages never render stored HTML. */
export function paragraphs(html: string | null): string[] {
  if (!html) return [];
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const blocks = [...body.querySelectorAll("p, li:not(:has(p)), h1, h2, h3")];
  const texts = (blocks.length ? blocks : [body]).map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
  return texts.filter(Boolean);
}
