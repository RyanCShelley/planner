"use client";

// Send to Teamwork (Ryan, 2026-12-15): work lives in Teamwork. Pick the project and task list (the last list used
// for each project is remembered), keep or set the due date, and the task is made there, assigned to him, and
// removed from Helm. If Teamwork refuses, Helm keeps the task.

import { useEffect, useState } from "react";
import { changed, showError } from "@/lib/data";
import { sendToTeamwork, teamworkProjects, teamworkTasklists, type TeamworkRef } from "@/lib/integrations";
import { notify } from "@/lib/task-moves";
import type { Item } from "@/lib/types";

const LAST_PROJECT = "helm:tw:project";
const lastList = (projectId: string) => `helm:tw:list:${projectId}`;
const read = (key: string) => (typeof window === "undefined" ? null : window.localStorage.getItem(key));

export function SendToTeamwork({ item, onSent, onCancel }: { item: Item; onSent: () => void; onCancel?: () => void }) {
  const [projects, setProjects] = useState<TeamworkRef[] | null>(null);
  const [projectId, setProjectId] = useState("");
  const [lists, setLists] = useState<TeamworkRef[] | null>(null);
  const [listId, setListId] = useState("");
  const [due, setDue] = useState(item.due_date ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    teamworkProjects().then((all) => {
      setProjects(all);
      const last = read(LAST_PROJECT);
      if (last && all.some((p) => p.id === last)) setProjectId(last);
    }, (e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!projectId) return;
    setLists(null);
    setListId("");
    teamworkTasklists(projectId).then((all) => {
      setLists(all);
      const last = read(lastList(projectId));
      setListId(last && all.some((l) => l.id === last) ? last : all.length === 1 ? all[0].id : "");
    }, (e: Error) => setError(e.message));
  }, [projectId]);

  async function send() {
    if (!listId) return;
    setBusy(true);
    try {
      const sent = await sendToTeamwork(item.id, listId, due || null, {
        project: projects?.find((p) => p.id === projectId)?.name, tasklist: lists?.find((l) => l.id === listId)?.name,
      });
      window.localStorage.setItem(LAST_PROJECT, projectId);
      window.localStorage.setItem(lastList(projectId), listId);
      changed();
      notify({ message: sent.subtasks_left ? `Moved to Teamwork, but ${sent.subtasks_left === 1 ? "1 subtask" : `${sent.subtasks_left} subtasks`} didn't go. Helm kept ${sent.subtasks_left === 1 ? "it" : "them"} as your own to move.` : "Moved to Teamwork", actionLabel: "Open", undo: () => window.open(sent.url, "_blank", "noopener") });
      onSent();
    } catch (e) {
      showError((e as Error).message);
      setBusy(false);
    }
  }

  const field = "mt-1 h-10 w-full rounded-lg border border-line bg-white px-3 text-base text-navy md:text-sm";
  return (
    <section aria-label="Send to Teamwork" className="space-y-2.5 text-sm">
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <label className="block">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Project</span>
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={!projects} className={field}>
          <option value="">{projects ? "Pick a project" : "Loading projects…"}</option>
          {projects?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Task list</span>
        <select value={listId} onChange={(e) => setListId(e.target.value)} disabled={!lists} className={field}>
          <option value="">{!projectId ? "Pick a project first" : lists ? "Pick a task list" : "Loading lists…"}</option>
          {lists?.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="text-[11px] font-bold uppercase tracking-wider text-muted">Due</span>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
      </label>
      <p className="text-xs text-muted">Assigned to you. Notes and links go in the description, and open subtasks go with it. It leaves Helm once Teamwork has it.</p>
      <div className="flex gap-2">
        <button type="button" disabled={!listId || busy} onClick={() => void send()}
          className="h-10 flex-1 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "Moving…" : "Move to Teamwork"}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="h-10 rounded-lg border border-line px-4 text-sm font-semibold text-navy">Cancel</button>}
      </div>
    </section>
  );
}
