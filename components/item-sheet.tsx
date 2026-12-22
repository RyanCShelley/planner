"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { Area, Item, Repeat } from "@/lib/types";
import { REPEATS, WD } from "@/lib/repeat";
import { makeDiscipline } from "@/lib/disciplines";
import { makeOwnTask, makeSubtask, useSubtasksOf } from "@/lib/subtasks";
import { isListed } from "@/lib/tasks-view";
import { completeItem, convertItemToNote, db, goalHref, mutate, pickForDay, showError, undoItemCompletion, unpick, useAreaRoles, useBatches, useBlocks, useDayPicks, useGoals, useItems, useProjects, useTeamworkConnection } from "@/lib/data";
import { addDays, dayLabel, today } from "@/lib/dates";
import { fmtLen, PARTS } from "@/lib/blocks";
import { SchedulePicker } from "./schedule-picker";
import { whenLabel, whenOf } from "@/lib/when";
import { RichText } from "./rich-text";
import { useMobileDialog } from "./use-mobile-dialog";
import { AttachButton, AttachmentList, useAttachUpload } from "./attachments";
import { removeItemFiles, useAttachments } from "@/lib/attachments";
import { AreaIcon } from "@/lib/icons";
import { SendToTeamwork } from "./send-to-teamwork";
import { SubtaskList } from "./subtask-list";
import { CalendarDays, CornerLeftUp, Ellipsis, ListTree, Layers, Flag, Flame, FolderKanban, NotebookPen, Repeat as RepeatIcon, Pin, Send, Shapes, Target, Timer, Trash2, UserRound, X } from "lucide-react";

const field = "min-h-10 min-w-0 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-sm outline-none focus:border-primary";
const label = "mb-1 block text-xs font-medium text-muted";

export function ItemSheet({ item, areas, onClose }: {
  item: Item | null;
  areas: Area[];
  onClose: () => void;
}) {
  // From a task to one of its subtasks and back, in the same card.
  const [jump, setJump] = useState<{ from: string; to: Item } | null>(null);
  if (!item) return null;
  const shown = jump?.from === item.id ? jump.to : item;
  async function go(id: string) {
    const { data, error } = await db().from("items").select("*").eq("id", id).single();
    if (error) showError(error.message);
    else setJump({ from: item!.id, to: data as Item });
  }
  return <TaskEditor key={shown.id} item={shown} areas={areas} onGo={go} onClose={() => { setJump(null); onClose(); }} />;
}

type Panel = "plan" | "duration" | "repeat" | "area" | "role" | "project" | "batch" | "slot" | "teamwork" | "parent" | "more" | null;

const chip = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] border px-2.5 text-xs font-medium transition-colors";
const chipOff = "border-line bg-white text-muted hover:text-navy hover:border-line-strong";
const chipOn = "border-transparent bg-primary-soft text-primary";

function ChipButton({ on, active, onClick, label, children }: { on?: boolean; active?: boolean; onClick: () => void; label?: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={active} aria-label={label}
      className={`${chip} ${on ? chipOn : chipOff} ${active ? "ring-2 ring-primary/30" : ""}`}>
      {children}
    </button>
  );
}

function TaskEditor({ item, areas, onGo, onClose }: {
  item: Item;
  areas: Area[];
  onGo: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [d, setD] = useState(item);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const busyClose = useRef(false);
  busyClose.current = busy;
  const { ref, error } = useMobileDialog(true, { panel: "card", onClose: () => { if (!busyClose.current) onClose(); } });
  const headingId = useId();
  const { projects } = useProjects();
  const { goals } = useGoals();
  const { roles } = useAreaRoles();
  const { batches } = useBatches();
  const day = today();
  const picks = useDayPicks(day);
  const picked = picks.some((p) => p.id === d.id);
  const { attachments, urls } = useAttachments(item.id);
  const files = useAttachUpload(item.id);
  const [dropping, setDropping] = useState(false);
  const teamwork = useTeamworkConnection().settings;
  // Send to Teamwork moves the task there; a task with files stays in Helm (Teamwork would lose them).
  const canSend = !!teamwork && !d.done_at && !attachments.length && !item.parent_id;
  const subtasks = useSubtasksOf(item.id);
  const [adding, setAdding] = useState(false);
  const main = useMainTask(item.parent_id);
  const isSub = !!item.parent_id;

  // A role belongs to the task's area; linking a goal brings the goal's role when none is set.
  function fitRole(next: Item, prev: Item): Item {
    let role_id = next.role_id;
    if (!role_id && next.goal_id && next.goal_id !== prev.goal_id) role_id = goals.find((g) => g.id === next.goal_id)?.role_id ?? null;
    if (role_id && roles.find((r) => r.id === role_id)?.area_id !== next.area_id) role_id = null;
    return { ...next, role_id };
  }
  const change = (patch: Partial<Item>) => setD((draft) => fitRole({ ...draft, ...patch }, draft));

  const set = <K extends keyof Item>(key: K, value: Item[K]) => setD((draft) => ({ ...draft, [key]: value }));
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const title = d.title.trim() || "Untitled";
  const area = areas.find((candidate) => candidate.id === d.area_id);
  const project = projects.find((candidate) => candidate.id === d.project_id);
  const areaRoles = roles.filter((r) => r.area_id === d.area_id);
  const role = roles.find((r) => r.id === d.role_id);
  const batch = d.project_id ? undefined : batches.find((b) => b.id === d.batch_id);

  async function persist() {
    const { notes, area_id, goal_id, project_id, role_id, due_date, due_time, repeat, repeat_days, must, block_id, est_min } = d;
    const due_window = d.due_window ?? null;
    const someday = !!d.someday;
    // The rest of a subtask comes from its main task.
    if (isSub) return mutate(db().from("items").update({ title, notes, due_date, due_time, due_window, must, est_min: est_min ?? null }).eq("id", d.id));
    // A batch is for tasks outside a project; filing it to a project takes it out of its batch.
    const batch_id = project_id ? null : d.batch_id ?? null;
    return mutate(db().from("items").update({
      title, notes, area_id, goal_id, project_id, role_id, batch_id, due_date, due_time, due_window, someday, repeat,
      repeat_days: repeat === "days" ? repeat_days : null,
      must, block_id, est_min: est_min ?? null,
    }).eq("id", d.id));
  }

  async function run(action: () => Promise<boolean>) {
    if (busy) return;
    setBusy(true);
    try {
      if (await action()) onClose();
    } finally {
      setBusy(false);
    }
  }

  async function toggleComplete() {
    if (d.done_at) return run(() => undoItemCompletion(d.id));
    return run(async () => {
      if (!(await persist())) return false;
      return completeItem(d.id).then(() => true, () => false);
    });
  }

  /** Opens a subtask or the main task, saving this one first. */
  async function go(id: string) {
    if (busy) return;
    setBusy(true);
    if (await persist()) await onGo(id);
    setBusy(false);
  }

  const toggleDay = (n: number) => {
    const days = new Set(d.repeat_days ?? []);
    if (days.has(n)) days.delete(n);
    else days.add(n);
    set("repeat_days", [...days].sort());
  };

  const noPlan = isSub ? "Main task's day" : "Plan";
  const planLabel = whenLabel(whenOf(d)) ?? noPlan;
  const repeatName = REPEATS.find(([value]) => value === d.repeat)?.[1];
  const estimates = [...new Set([15, 30, 45, 60, 90, 120, 180, ...(d.est_min ? [d.est_min] : [])])].sort((x, y) => x - y);
  const panelBox = "rounded-[var(--radius-card)] border border-line bg-surface-muted/50 p-3";

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      // Mac: drop files onto the card, or paste a screenshot.
      onDragOver={(event) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDropping(true); } }}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDropping(false); }}
      onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); setDropping(false); void files.add([...event.dataTransfer.files]); }}
      onPaste={(event) => { const pasted = [...event.clipboardData.files]; if (pasted.length) { event.preventDefault(); void files.add(pasted); } }}
      className={`${dropping ? "ring-4 ring-primary/40" : ""} fixed inset-x-0 bottom-[var(--sheet-bottom,0px)] top-auto m-0 max-h-[var(--sheet-height,90dvh)] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-surface p-0 text-text shadow-2xl backdrop:bg-black/40 open:flex md:z-40 md:bottom-auto md:left-auto md:right-6 md:top-20 md:max-h-[calc(100dvh-7rem)] md:w-[30rem] md:rounded-2xl md:border md:border-line md:shadow-2xl`}
    >
      <h2 id={headingId} className="sr-only">Task</h2>
      <form onSubmit={(event) => { event.preventDefault(); void run(persist); }} className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-1.5 border-b border-line px-3 py-2">
          <div role="group" aria-label="When" className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
            <ChipButton on={planLabel !== noPlan} active={panel === "plan"} onClick={() => toggle("plan")} label={planLabel !== noPlan ? `Plan: ${planLabel}` : isSub ? "Plan: same day as main task" : "Plan"}>
              <CalendarDays className="size-3.5" aria-hidden="true" />{planLabel}
            </ChipButton>
            <ChipButton on={!!d.est_min} active={panel === "duration"} onClick={() => toggle("duration")} label={d.est_min ? `Duration: ${fmtLen(d.est_min)}` : "Duration"}>
              <Timer className="size-3.5" aria-hidden="true" />
              {d.est_min ? <span>{fmtLen(d.est_min)}</span> : <span className="hidden sm:inline">Duration</span>}
            </ChipButton>
            {!isSub && <ChipButton on={d.repeat !== "never"} active={panel === "repeat"} onClick={() => toggle("repeat")} label={d.repeat !== "never" ? `Repeats: ${repeatName}` : "Repeat"}>
              <RepeatIcon className="size-3.5" aria-hidden="true" />{d.repeat !== "never" && <span>{repeatName}</span>}
            </ChipButton>}
          </div>
          {!d.done_at && !isSub && (picked || picks.length < 3) && (
            <button
              type="button"
              aria-pressed={picked}
              aria-label={picked ? "Remove from Today's top 3" : "Add to Today's top 3"}
              title={picked ? "Remove from Today's top 3" : "Pin to Today's top 3"}
              onClick={async () => {
                if (picked) return void unpick(d);
                if (await pickForDay(d, day, picks) && d.due_date !== day) setD((draft) => ({ ...draft, due_date: day, block_id: null }));
              }}
              className={`grid size-8 place-items-center rounded-[var(--radius-control)] ${picked ? "bg-primary-soft text-primary" : "text-muted hover:text-navy hover:bg-surface-muted"}`}
            >
              <Pin className="size-4" aria-hidden="true" />
            </button>
          )}
          <button type="button" aria-pressed={d.must} aria-label="Must do" title="Must do" onClick={() => set("must", !d.must)}
            className={`grid size-8 place-items-center rounded-[var(--radius-control)] ${d.must ? "text-[var(--sun-strong)]" : "text-muted hover:text-navy"} hover:bg-surface-muted`}>
            <Flag className="size-4" fill={d.must ? "currentColor" : "none"} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Close task" disabled={busy} onClick={onClose}
            className="grid size-8 place-items-center rounded-[var(--radius-control)] text-muted hover:bg-surface-muted hover:text-navy">
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-3 md:min-h-[16rem]">
          {panel === "plan" && (
            <div className={panelBox + " space-y-3"}>
              <SchedulePicker autoFocus subtask={isSub} value={whenOf(d)} onPick={(when) => { setD((draft) => ({ ...draft, ...when })); setPanel(null); }}
                onTime={(when) => setD((draft) => ({ ...draft, ...when }))} />
              {!isSub && <BlockPicker value={d.block_id} date={d.due_date} onChange={(block_id, date) => setD({ ...d, block_id, due_date: date ?? d.due_date, due_window: block_id ? null : d.due_window })} />}
            </div>
          )}
          {panel === "duration" && (
            <div role="group" aria-label="Estimate" className={panelBox + " flex flex-wrap gap-1.5"}>
              {estimates.map((minutes) => (
                <button key={minutes} type="button" aria-pressed={d.est_min === minutes} onClick={() => { set("est_min", minutes); setPanel(null); }}
                  className={`${chip} ${d.est_min === minutes ? chipOn : chipOff}`}>{fmtLen(minutes)}</button>
              ))}
              {d.est_min ? <button type="button" onClick={() => { set("est_min", null); setPanel(null); }} className={`${chip} ${chipOff}`}>Clear</button> : null}
            </div>
          )}
          {panel === "repeat" && (
            <div className={panelBox + " space-y-2"}>
              <label className="block">
                <span className={label}>Repeats</span>
                <select value={d.repeat} onChange={(e) => set("repeat", e.target.value as Repeat)} className={field}>
                  {REPEATS.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>
              {d.repeat === "days" && (
                <div className="flex flex-wrap gap-1">
                  {WD.map((day, index) => <Chip key={day} on={!!d.repeat_days?.includes(index)} onClick={() => toggleDay(index)}>{day}</Chip>)}
                </div>
              )}
              {d.repeat !== "never" && !d.done_at && subtasks.length === 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2">
                  <button type="button" disabled={busy} onClick={() => void makeDiscipline(d).then((ok) => { if (ok) onClose(); })}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-3 text-[13px] font-medium text-navy hover:bg-surface-muted">
                    <Flame className="size-3.5 text-primary" aria-hidden="true" />Make it a discipline
                  </button>
                  <span className="text-xs text-muted">Tracks it as a streak in Disciplines and removes this repeating task.</span>
                </div>
              )}
            </div>
          )}

          {main && (
            <button type="button" disabled={busy} onClick={() => void go(main.id)} className="-mb-1 flex min-h-8 max-w-full items-center gap-1.5 pl-10 text-left text-xs font-semibold text-primary hover:underline">
              <CornerLeftUp className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">Subtask of {main.title}</span>
            </button>
          )}
          <div className="flex items-start gap-2">
            <label className="grid size-8 shrink-0 cursor-pointer place-items-center pt-1">
              <input type="checkbox" aria-label={d.done_at ? "Reopen task" : "Mark complete"} checked={!!d.done_at} disabled={busy}
                className="task-circle" onChange={() => void toggleComplete()} />
            </label>
            <textarea value={d.title} rows={1} onChange={(e) => set("title", e.target.value)} aria-label="Title"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
              className="min-w-0 flex-1 resize-none bg-transparent py-1 text-lg font-semibold leading-7 text-navy outline-none focus-visible:outline-none [field-sizing:content]" />
          </div>
          {!isSub && (
            <div className="flex flex-wrap items-center gap-1.5 pl-10">
              <ChipButton on={!!area} active={panel === "area"} onClick={() => toggle("area")} label={area ? `Area: ${area.name}` : "Area"}>
                {area ? <AreaIcon icon={area.icon} color={area.color} className="size-3.5" /> : <Shapes className="size-3.5" aria-hidden="true" />}
                <span className="max-w-28 truncate">{area ? area.name : "Area"}</span>
              </ChipButton>
              <ChipButton on={!!project} active={panel === "project"} onClick={() => toggle("project")} label={project ? `Project: ${project.title}` : "Project"}>
                <FolderKanban className="size-3.5" aria-hidden="true" />
                <span className="max-w-28 truncate">{project ? project.title : "Project"}</span>
              </ChipButton>
              {role && (
                <ChipButton on active={panel === "role"} onClick={() => toggle("role")} label={`Role: ${role.name}`}>
                  <AreaIcon icon={role.icon} color={area?.color} className="size-3.5" />
                  <span className="max-w-24 truncate">{role.name}</span>
                </ChipButton>
              )}
              {batch && (
                <ChipButton on active={panel === "batch"} onClick={() => toggle("batch")} label={`Batch: ${batch.name}`}>
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: batch.color }} />
                  <span className="max-w-24 truncate">{batch.name}</span>
                </ChipButton>
              )}
            </div>
          )}
          <div className="pl-10">
            <GoalSection item={d} areas={areas} />
          </div>
          {!isSub && (subtasks.length > 0 || !d.done_at) && (
            <section aria-label="Subtasks" className="pl-7">
              {subtasks.length > 0 && <h3 className="pl-3 text-xs font-semibold text-muted">Subtasks · {subtasks.filter((s) => s.done_at).length} of {subtasks.length} done</h3>}
              <SubtaskList main={d} subtasks={subtasks} onOpen={(s) => void go(s.id)} adding={adding} onAdding={setAdding} menu={false} />
            </section>
          )}
          <div className="pl-10">
            <RichText value={d.notes ?? ""} onChange={(notes) => set("notes", notes || null)} label="Task notes" placeholder="Description" minimal />
          </div>
          {(attachments.length > 0 || files.uploading.length > 0) && (
            <div className="pl-10">
              <AttachmentList attachments={attachments} urls={urls} uploading={files.uploading} />
            </div>
          )}
          {dropping && <p className="pl-10 text-xs font-medium text-primary">Drop to attach</p>}

          {panel === "area" && (
            <div role="group" aria-label="Area" className={panelBox + " flex flex-wrap gap-1.5"}>
              {areas.map((a) => (
                <button key={a.id} type="button" aria-pressed={d.area_id === a.id} onClick={() => { change({ area_id: a.id }); setPanel(null); }}
                  className={`${chip} ${d.area_id === a.id ? chipOn : chipOff}`}>
                  <AreaIcon icon={a.icon} color={a.color} className="size-3.5" />{a.name}
                </button>
              ))}
              <button type="button" aria-pressed={!d.area_id} onClick={() => { change({ area_id: null }); setPanel(null); }} className={`${chip} ${!d.area_id ? chipOn : chipOff}`}>No area</button>
            </div>
          )}
          {panel === "role" && (
            <div role="group" aria-label="Role" className={panelBox + " flex flex-wrap gap-1.5"}>
              {areaRoles.map((r) => (
                <button key={r.id} type="button" aria-pressed={d.role_id === r.id} onClick={() => { set("role_id", r.id); setPanel(null); }}
                  className={`${chip} ${d.role_id === r.id ? chipOn : chipOff}`}>
                  <AreaIcon icon={r.icon} color={area?.color} className="size-3.5" />{r.name}
                </button>
              ))}
              <button type="button" aria-pressed={!d.role_id} onClick={() => { set("role_id", null); setPanel(null); }} className={`${chip} ${!d.role_id ? chipOn : chipOff}`}>No role</button>
            </div>
          )}
          {panel === "project" && (
            <div className={panelBox}>
              <label className="block">
                <span className={label}>Project</span>
                <select value={d.project_id ?? ""} onChange={(e) => {
                  const next = projects.find((candidate) => candidate.id === e.target.value);
                  setD((draft) => fitRole({ ...draft, project_id: next?.id ?? null, goal_id: next ? goals.find((g) => g.project_id === next.id)?.id ?? null : null, area_id: next?.area_id ?? draft.area_id }, draft));
                  setPanel(null);
                }} className={field}>
                  <option value="">No project</option>
                  {projects.filter((candidate) => candidate.status !== "done" || candidate.id === d.project_id).map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>{candidate.title}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {panel === "batch" && (
            <div role="group" aria-label="Batch" className={panelBox + " flex flex-wrap gap-1.5"}>
              {batches.map((b) => (
                <button key={b.id} type="button" aria-pressed={d.batch_id === b.id} onClick={() => { set("batch_id", b.id); setPanel(null); }}
                  className={`${chip} ${d.batch_id === b.id ? chipOn : chipOff}`}>
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: b.color }} />{b.name}
                </button>
              ))}
              <button type="button" aria-pressed={!d.batch_id} onClick={() => { set("batch_id", null); setPanel(null); }} className={`${chip} ${!d.batch_id ? chipOn : chipOff}`}>No batch</button>
            </div>
          )}
          {panel === "teamwork" && canSend && (
            <div className={panelBox}>
              <SendToTeamwork item={{ ...d, title }} onSent={onClose} onCancel={() => setPanel(null)} />
            </div>
          )}
          {panel === "parent" && (
            <div className={panelBox}>
              <MainTaskPicker item={d} onPick={(m) => void run(async () => (await persist()) && makeSubtask({ ...d, title }, m))} />
            </div>
          )}
          {panel === "more" && (
            <div className={panelBox + " space-y-2"}>
              <div className="flex flex-wrap gap-1.5">
                {!isSub && areaRoles.length > 0 && (
                  <button type="button" className={`${chip} ${role ? chipOn : chipOff}`} onClick={() => setPanel("role")}>
                    <UserRound className="size-3.5" aria-hidden="true" />{role ? `Role: ${role.name}` : "Role"}
                  </button>
                )}
                {!isSub && !project && batches.length > 0 && (
                  <button type="button" className={`${chip} ${batch ? chipOn : chipOff}`} onClick={() => setPanel("batch")}>
                    <Layers className="size-3.5" aria-hidden="true" />{batch ? `Batch: ${batch.name}` : "Batch"}
                  </button>
                )}
                {canSend && (
                  <button type="button" className={`${chip} ${chipOff}`} onClick={() => setPanel("teamwork")}>
                    <Send className="size-3.5" aria-hidden="true" />Send to Teamwork
                  </button>
                )}
                {!d.done_at && isSub && (
                  <button type="button" disabled={busy} className={`${chip} ${chipOff}`} onClick={() => void run(async () => (await persist()) && makeOwnTask({ ...d, title }))}>
                    <CornerLeftUp className="size-3.5" aria-hidden="true" />Make it its own task</button>
                )}
                {!d.done_at && !isSub && subtasks.length === 0 && (
                  <button type="button" disabled={busy} className={`${chip} ${chipOff}`} onClick={() => setPanel("parent")}>
                    <ListTree className="size-3.5" aria-hidden="true" />Make it a subtask of…</button>
                )}
                {!d.done_at && !isSub && !attachments.length && subtasks.length === 0 && (
                  <button type="button" disabled={busy} className={`${chip} ${chipOff}`}
                    onClick={() => void run(() => convertItemToNote(d.id, title, d.notes, d.area_id))}><NotebookPen className="size-3.5" aria-hidden="true" />Convert to note</button>
                )}
              </div>
            </div>
          )}
        </div>

        <footer className="shrink-0 border-t border-line bg-surface px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
          {confirmDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-2 py-0.5 text-sm">
              <span className="font-medium text-navy">
                {subtasks.length ? `Delete task and ${subtasks.length === 1 ? "its subtask" : `${subtasks.length} subtasks`}?` : `Delete this ${isSub ? "subtask" : "task"}?`}
              </span>
              <div className="flex items-center gap-1.5">
                <button type="button" className={`${chip} ${chipOff}`} onClick={() => setConfirmDelete(false)}>Cancel</button>
                <button type="button" disabled={busy} className={`${chip} border-transparent bg-danger text-white`}
                  onClick={() => void run(async () => { await removeItemFiles(d.id); return mutate(db().from("items").delete().eq("id", d.id)); })}>Delete</button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  aria-label={isSub ? "Delete subtask" : "Delete task"}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-white px-2.5 text-xs font-medium text-danger hover:border-danger/40 hover:bg-danger/5"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
                <AttachButton count={attachments.length} onFiles={(picked) => void files.add(picked)} className={`${chip} ${attachments.length ? chipOn : chipOff}`} />
                <ChipButton active={panel === "more"} onClick={() => toggle("more")} label="More actions">
                  <Ellipsis className="size-3.5" aria-hidden="true" />
                  <span>More</span>
                </ChipButton>
              </div>
              <button type="submit" disabled={busy} className="h-9 shrink-0 rounded-full bg-primary px-5 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Save</button>
            </div>
          )}
        </footer>
      </form>
    </dialog>
  );
}

/** The task a subtask belongs to. */
function useMainTask(id: string | null | undefined) {
  const [main, setMain] = useState<Pick<Item, "id" | "title"> | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    void db().from("items").select("id, title").eq("id", id).maybeSingle().then(({ data }) => { if (live) setMain(data); });
    return () => { live = false; };
  }, [id]);
  return id ? main : null;
}

/** Pick the task this one goes under. */
function MainTaskPicker({ item, onPick }: { item: Item; onPick: (main: Item) => void }) {
  const { items } = useItems();
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const found = items.filter((i) => isListed(i) && !i.parent_id && i.id !== item.id && (!words || i.title.toLowerCase().includes(words)))
    // Tasks in the same area first: most steps sit beside the task they belong to.
    .sort((a, b) => Number(b.area_id === item.area_id) - Number(a.area_id === item.area_id));
  return (
    <div className="space-y-2">
      <label className="block">
        <span className={label}>Make it a subtask of</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
          placeholder="Search your open tasks" className={`${field} text-base md:text-sm`} />
      </label>
      <ul aria-label="Open tasks" className="max-h-48 overflow-y-auto">
        {found.slice(0, 30).map((i) => (
          <li key={i.id}><button type="button" onClick={() => onPick(i)} className="min-h-10 w-full rounded-[var(--radius-control)] px-2 py-1.5 text-left text-sm text-navy hover:bg-white">{i.title}</button></li>
        ))}
        {!found.length && <li className="px-2 py-2 text-sm text-muted">No open task matches.</li>}
      </ul>
    </div>
  );
}

export function Chip({ on, color, onClick, children }: { on: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 rounded-full border px-3 text-xs transition ${on ? "border-accent text-text" : "border-line text-muted/60 hover:text-text"}`}
      style={on && color ? { borderColor: `var(--area-${color})` } : undefined}
    >
      {children}
    </button>
  );
}

// Put an action into a block without dragging (the way to schedule on iPhone).
function BlockPicker({ value, date, onChange }: { value: string | null; date: string | null; onChange: (id: string | null, date?: string) => void }) {
  const from = date && date < today() ? date : today();
  const until = date && date > addDays(today(), 13) ? date : addDays(today(), 13);
  const { blocks } = useBlocks(from, until);
  const order = (p: string) => PARTS.findIndex((x) => x.id === p);
  const sorted = [...blocks].sort((a, b) => a.date.localeCompare(b.date) || order(a.part_of_day) - order(b.part_of_day));
  return (
    <label className="block">
      <span className={label}>Focus Slot</span>
      <select value={value ?? ""} onChange={(e) => {
        const block = sorted.find((candidate) => candidate.id === e.target.value);
        onChange(block?.id ?? null, block?.date);
      }} className={field}>
        <option value="">No Focus Slot</option>
        {value && !sorted.some((block) => block.id === value) && <option value={value}>Current Focus Slot</option>}
        {sorted.map((b) => (
          <option key={b.id} value={b.id}>
            {dayLabel(b.date)} · {PARTS.find((p) => p.id === b.part_of_day)?.label} · {b.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Why this task matters: the goal of the project it belongs to. Read only; the project sets it. */
function GoalSection({ item, areas }: { item: Item; areas: Area[] }) {
  const { goals } = useGoals();
  const goal = goals.find((candidate) => candidate.id === item.goal_id && !!candidate.project_id);
  if (!goal) return null;
  const goalArea = areas.find((area) => area.id === goal.area_id);
  return (
    <section aria-label="Goal" className="text-sm">
      <div className="flex items-start gap-2">
        <Target className="mt-0.5 size-4 shrink-0" style={{ color: goalArea ? `var(--area-${goalArea.color})` : "var(--muted)" }} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <span className="sr-only">Toward goal </span>
          <Link href={goalHref(goal)} className="break-words font-medium text-navy hover:underline">{goal.goal}</Link>
          {goal.purpose && <p className="whitespace-pre-line break-words text-xs text-muted"><span className="sr-only">Purpose: </span>{goal.purpose}</p>}
        </div>
      </div>
    </section>
  );
}
