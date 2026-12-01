"use client";

import { ChevronDown } from "lucide-react";
import { fmtLen } from "@/lib/blocks";
import type { TriageSuggestion } from "@/lib/integrations";
import type { Area, Goal, Item, Project } from "@/lib/types";

/** What a suggestion row will save. It starts as Helm's guess and the person can change any part before Apply. */
export type TriageDraft = {
  type: "task" | "note";
  areaId: string | null;
  /** "p:<project id>", "g:<standalone goal id>", or "" for neither. */
  target: string;
  estMin: number | null;
};

export const DURATIONS = [5, 10, 15, 30, 45, 60, 90, 120, 180];

/** Turns Helm's names into ids. Unknown names fall back to what the task already has. */
export function draftFromSuggestion(item: Item, s: TriageSuggestion, areas: Area[], projects: Project[], goals: Goal[]): TriageDraft {
  const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  const project = projects.find((p) => p.status !== "done" && same(p.title, s.project));
  const goal = project ? undefined : goals.find((g) => !g.project_id && g.status === "active" && same(g.goal, s.goal ?? s.project));
  const area = areas.find((a) => same(a.name, s.area));
  return {
    type: s.type === "note" ? "note" : "task",
    areaId: project?.area_id ?? goal?.area_id ?? area?.id ?? item.area_id,
    target: project ? `p:${project.id}` : goal ? `g:${goal.id}` : item.project_id ? `p:${item.project_id}` : item.goal_id ? `g:${item.goal_id}` : "",
    estMin: s.est_min ?? item.est_min ?? null,
  };
}

export const sameDraft = (a: TriageDraft, b: TriageDraft) =>
  a.type === b.type && a.areaId === b.areaId && (a.type === "note" || (a.target === b.target && a.estMin === b.estMin));

/**
 * A chip that reads like the old one-line summary but is a native select underneath (an invisible select over the label),
 * so it stays as narrow as its text and opens the system picker on iPhone. The select is 16px so iOS doesn't zoom.
 */
function Chip<T extends string | number>({ label, value, text, disabled, onChange, children, muted }: {
  label: string;
  value: T | "";
  text: string;
  disabled: boolean;
  onChange: (value: string) => void;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <span className={`relative inline-flex h-8 max-w-full items-center gap-1 rounded-full border px-2.5 text-xs focus-within:outline-2 focus-within:outline-primary ${
      muted ? "border-dashed border-line text-muted" : "border-line bg-white text-navy"} ${disabled ? "opacity-50" : "hover:bg-surface-muted"}`}>
      <span className="truncate">{text}</span>
      <ChevronDown className="size-3 shrink-0 text-muted" aria-hidden="true" />
      <select aria-label={label} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0 text-base">
        {children}
      </select>
    </span>
  );
}

export function SuggestionRow({ item, draft, original, areas, projects, goals, disabled, onChange, onApply }: {
  item: Item;
  draft: TriageDraft;
  original: TriageDraft;
  areas: Area[];
  projects: Project[];
  goals: Goal[];
  disabled: boolean;
  onChange: (draft: TriageDraft) => void;
  onApply: () => void;
}) {
  const edited = !sameDraft(draft, original);
  const areaProjects = projects.filter((p) => p.status !== "done" && p.area_id === draft.areaId);
  const areaGoals = goals.filter((g) => !g.project_id && g.status === "active" && g.area_id === draft.areaId);
  const [kind, targetId] = draft.target.split(":");
  const targetName = kind === "p" ? projects.find((p) => p.id === targetId)?.title : kind === "g" ? goals.find((g) => g.id === targetId)?.goal : "";
  const durations = [...new Set([...DURATIONS, ...(draft.estMin ? [draft.estMin] : [])])].sort((x, y) => x - y);

  function setArea(areaId: string | null) {
    // A project or goal from another area no longer fits.
    const [kind, id] = draft.target.split(":");
    const fits = kind === "p" ? projects.some((p) => p.id === id && p.area_id === areaId)
      : kind === "g" ? goals.some((g) => g.id === id && g.area_id === areaId) : true;
    onChange({ ...draft, areaId, target: fits ? draft.target : "" });
  }

  return (
    <li className="py-2" data-testid="suggestion-row">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-sm text-navy">
          {item.title}
          {edited && <span className="ml-2 rounded-full bg-surface-muted px-1.5 py-0.5 align-middle text-[11px] font-medium text-muted">Edited</span>}
        </p>
        <button type="button" disabled={disabled} className="-my-2 min-h-11 shrink-0 px-2 text-sm font-semibold text-button"
          aria-label={`Apply suggestion for ${item.title}`} onClick={onApply}>Apply</button>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        <Chip label="Type" value={draft.type} text={draft.type === "note" ? "Note" : "Task"} disabled={disabled}
          onChange={(value) => onChange({ ...draft, type: value as TriageDraft["type"] })}>
          <option value="task">Task</option>
          <option value="note">Note</option>
        </Chip>
        <Chip label="Area" value={draft.areaId ?? ""} text={areas.find((a) => a.id === draft.areaId)?.name ?? "No area"} muted={!draft.areaId}
          disabled={disabled} onChange={(value) => setArea(value || null)}>
          <option value="">No area</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Chip>
        {draft.type === "task" && (
          <>
            <Chip label="Project or goal" value={draft.target} text={targetName || "No project or goal"} muted={!targetName}
              disabled={disabled} onChange={(value) => onChange({ ...draft, target: value })}>
              <option value="">No project or goal</option>
              {areaProjects.length > 0 && (
                <optgroup label="Projects">
                  {areaProjects.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.title}</option>)}
                </optgroup>
              )}
              {areaGoals.length > 0 && (
                <optgroup label="Goals">
                  {areaGoals.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.goal}</option>)}
                </optgroup>
              )}
            </Chip>
            <Chip label="Duration" value={draft.estMin ?? ""} text={draft.estMin ? fmtLen(draft.estMin) : "No estimate"} muted={!draft.estMin}
              disabled={disabled} onChange={(value) => onChange({ ...draft, estMin: value ? Number(value) : null })}>
              <option value="">No estimate</option>
              {durations.map((m) => <option key={m} value={m}>{fmtLen(m)}</option>)}
            </Chip>
          </>
        )}
      </div>
    </li>
  );
}
