"use client";

import { useState } from "react";
import { CalendarDays, Plus } from "lucide-react";
import { db, mutate, useBlocks } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { INBOX_WHEN, whenLabel, type When } from "@/lib/when";
import type { Project } from "@/lib/types";
import { SchedulePicker } from "./schedule-picker";

/**
 * One action straight into a project, no Brain Dump or chunking: type it, optionally pick a date, Enter.
 * The goal and role follow from the project (database triggers link the project's goal and its role).
 * With no date the action stays on the project page (not the Inbox) until it is dated.
 */
export function AddProjectAction({ project }: { project: Pick<Project, "id" | "area_id"> }) {
  const t = today();
  const { blocks } = useBlocks(t, addDays(t, 13));
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState<When>(INBOX_WHEN);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const label = whenLabel(when, blocks);

  async function add() {
    const text = title.trim();
    if (!text || saving) return;
    setSaving(true);
    const ok = await mutate(db().from("items").insert({ title: text, area_id: project.area_id, project_id: project.id, ...when }));
    setSaving(false);
    if (ok) {
      setTitle("");
      setWhen(INBOX_WHEN);
      setPicking(false);
    }
  }

  return (
    <div className="pt-2">
      <div className="flex items-center gap-2 border-t border-[var(--line)] pt-2.5">
        <Plus className="size-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void add();
            }
          }}
          aria-label="Add an action"
          placeholder="Add an action"
          className="min-h-10 min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--muted)] md:text-sm"
        />
        <button
          type="button"
          onClick={() => setPicking((v) => !v)}
          aria-expanded={picking}
          aria-label={label ? `Date: ${label}` : "Pick a date"}
          className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs ${label ? "bg-[var(--primary-soft)] font-medium text-[var(--primary)]" : "text-[var(--muted)] hover:bg-[var(--primary-soft)]"}`}
        >
          <CalendarDays className="size-4" aria-hidden="true" />
          <span className={label ? "" : "hidden sm:inline"}>{label ?? "No date"}</span>
        </button>
        <button
          type="button"
          onClick={() => void add()}
          disabled={!title.trim() || saving}
          aria-label="Add action"
          className="min-h-9 shrink-0 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white disabled:opacity-30"
        >
          Add
        </button>
      </div>
      {picking && (
        <SchedulePicker
          autoFocus
          value={when}
          onPick={(next) => {
            setWhen(next);
            setPicking(false);
          }}
          onTime={setWhen}
          className="mt-2 md:ml-6 md:max-w-sm"
        />
      )}
    </div>
  );
}
