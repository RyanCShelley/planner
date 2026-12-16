"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import type { Area, Item, Repeat } from "@/lib/types";
import { REPEATS, WD } from "@/lib/repeat";
import { makeDiscipline } from "@/lib/disciplines";
import { completeItem, convertItemToNote, db, goalHref, mutate, pickForDay, undoItemCompletion, unpick, useAreaRoles, useBatches, useBlocks, useDayPicks, useGoals, useProjects, useTeamworkConnection } from "@/lib/data";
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
import { CalendarDays, Ellipsis, Layers, Flag, Flame, FolderKanban, NotebookPen, Repeat as RepeatIcon, Pin, Send, Shapes, Target, Timer, Trash2, UserRound, X } from "lucide-react";

const field = "min-h-10 min-w-0 w-full rounded-[var(--radius-control)] border border-line bg-white px-3 py-1.5 text-sm outline-none focus:border-primary";
const label = "mb-1 block text-xs font-medium text-muted";

export function ItemSheet({ item, areas, onClose }: {
  item: Item | null;
  areas: Area[];
  onClose: () => void;
}) {
  return item ? <TaskEditor key={item.id} item={item} areas={areas} onClose={onClose} /> : null;
}

type Panel = "plan" | "duration" | "repeat" | "area" | "role" | "project" | "batch" | "slot" | "teamwork" | "more" | null;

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

function TaskEditor({ item, areas, onClose }: {
  item: Item;
  areas: Area[];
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
  const canSend = !!teamwork && !d.done_at && !attachments.length;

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

  const toggleDay = (n: number) => {
    const days = new Set(d.repeat_days ?? []);
    if (days.has(n)) days.delete(n);
    else days.add(n);
    set("repeat_days", [...days].sort());
  };

  const planLabel = whenLabel(whenOf(d)) ?? "Plan";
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
            <ChipButton on={planLabel !== "Plan"} active={panel === "plan"} onClick={() => toggle("plan")} label={planLabel !== "Plan" ? `Plan: ${planLabel}` : "Plan"}>
              <CalendarDays className="size-3.5" aria-hidden="true" />{planLabel}
            </ChipButton>
            <ChipButton on={!!d.est_min} active={panel === "duration"} onClick={() => toggle("duration")} label={d.est_min ? `Duration: ${fmtLen(d.est_min)}` : "Duration"}>
              <Timer className="size-3.5" aria-hidden="true" />{d.est_min ? fmtLen(d.est_min) : "Duration"}
            </ChipButton>
            <ChipButton on={d.repeat !== "never"} active={panel === "repeat"} onClick={() => toggle("repeat")} label={d.repeat !== "never" ? `Repeats: ${repeatName}` : "Repeat"}>
              <RepeatIcon className="size-3.5" aria-hidden="true" />{d.repeat !== "never" && <span>{repeatName}</span>}
            </ChipButton>
          </div>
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
              <SchedulePicker autoFocus value={whenOf(d)} onPick={(when) => { setD((draft) => ({ ...draft, ...when })); setPanel(null); }}
                onTime={(when) => setD((draft) => ({ ...draft, ...when }))} />
              <BlockPicker value={d.block_id} date={d.due_date} onChange={(block_id, date) => setD({ ...d, block_id, due_date: date ?? d.due_date, due_window: block_id ? null : d.due_window })} />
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
              {d.repeat !== "never" && !d.done_at && (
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

          <div className="flex items-start gap-2">
            <label className="grid size-8 shrink-0 cursor-pointer place-items-center pt-1">
              <input type="checkbox" aria-label={d.done_at ? "Reopen task" : "Mark complete"} checked={!!d.done_at} disabled={busy}
                className="size-[18px] accent-[var(--primary)]" onChange={() => void toggleComplete()} />
            </label>
            <textarea value={d.title} rows={1} onChange={(e) => set("title", e.target.value)} aria-label="Title"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
              className="min-w-0 flex-1 resize-none bg-transparent py-1 text-lg font-semibold leading-7 text-navy outline-none focus-visible:outline-none [field-sizing:content]" />
          </div>
          <div className="pl-10">
            <GoalSection item={d} areas={areas} onChange={(goal_id, project_id, area_id) => change({ goal_id, project_id, area_id })} />
          </div>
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
          {panel === "more" && (
            <div className={panelBox + " space-y-2"}>
              <div className="flex flex-wrap gap-1.5">
                {!d.done_at && !attachments.length && (
                  <button type="button" disabled={busy} className={`${chip} ${chipOff}`}
                    onClick={() => void run(() => convertItemToNote(d.id, title, d.notes, d.area_id))}><NotebookPen className="size-3.5" aria-hidden="true" />Convert to note</button>
                )}
                <button type="button" disabled={busy} className={`${chip} ${chipOff} text-danger hover:text-danger`} onClick={() => setConfirmDelete(true)}>
                  <Trash2 className="size-3.5" aria-hidden="true" />Delete task
                </button>
              </div>
              {confirmDelete && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Delete this task permanently?</span>
                  <button type="button" className={`${chip} ${chipOff}`} onClick={() => setConfirmDelete(false)}>Cancel</button>
                  <button type="button" disabled={busy} className={`${chip} border-transparent bg-danger text-white`}
                    onClick={() => void run(async () => { await removeItemFiles(d.id); return mutate(db().from("items").delete().eq("id", d.id)); })}>Delete</button>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="shrink-0 border-t border-line bg-surface px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
          <div className="flex items-center gap-1.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              <ChipButton on={!!area} active={panel === "area"} onClick={() => toggle("area")} label={area ? `Area: ${area.name}` : "Area"}>
                {area ? <AreaIcon icon={area.icon} color={area.color} className="size-3.5" /> : <Shapes className="size-3.5" aria-hidden="true" />}
                <span className="max-w-28 truncate">{area ? area.name : "Area"}</span>
              </ChipButton>
              {!d.done_at && (picked || picks.length < 3) && (
                <ChipButton on={picked} onClick={async () => {
                  if (picked) return void unpick(d);
                  // Picking moves the task to today; the draft follows so Save doesn't move it back.
                  if (await pickForDay(d, day, picks) && d.due_date !== day) setD((draft) => ({ ...draft, due_date: day, block_id: null }));
                }} label={picked ? "Remove from Today's top 3" : "Add to Today's top 3"}>
                  <Pin className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Today&apos;s top 3</span>
                </ChipButton>
              )}
              {areaRoles.length > 0 && (
                <ChipButton on={!!role} active={panel === "role"} onClick={() => toggle("role")} label={role ? `Role: ${role.name}` : "Role"}>
                  {role ? <AreaIcon icon={role.icon} color={area?.color} className="size-3.5" /> : <UserRound className="size-3.5" aria-hidden="true" />}
                  <span className="max-w-24 truncate">{role ? role.name : "Role"}</span>
                </ChipButton>
              )}
              {!project && batches.length > 0 && (
                <ChipButton on={!!batch} active={panel === "batch"} onClick={() => toggle("batch")} label={batch ? `Batch: ${batch.name}` : "Batch"}>
                  {batch ? <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: batch.color }} /> : <Layers className="size-3.5" aria-hidden="true" />}
                  <span className="max-w-24 truncate">{batch ? batch.name : "Batch"}</span>
                </ChipButton>
              )}
              <ChipButton on={!!project} active={panel === "project"} onClick={() => toggle("project")} label={project ? `Project: ${project.title}` : "Project"}>
                <FolderKanban className="size-3.5" aria-hidden="true" />
                {project && <span className="max-w-28 truncate">{project.title}</span>}
              </ChipButton>
              {canSend && (
                <ChipButton active={panel === "teamwork"} onClick={() => toggle("teamwork")} label="Send to Teamwork">
                  <Send className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Teamwork</span>
                </ChipButton>
              )}
              <AttachButton count={attachments.length} onFiles={(picked) => void files.add(picked)} className={`${chip} ${attachments.length ? chipOn : chipOff}`} />
              <ChipButton active={panel === "more"} onClick={() => toggle("more")} label="More actions">
                <Ellipsis className="size-3.5" aria-hidden="true" />
              </ChipButton>
            </div>
            <button type="submit" disabled={busy} className="h-8 shrink-0 rounded-[var(--radius-control)] bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-50">Save</button>
          </div>
        </footer>
      </form>
    </dialog>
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

type GoalChange = (goal: string | null, project: string | null, area: string | null) => void;

/** Why this task matters: the goal it serves and that goal's purpose, or a way to link one. */
function GoalSection({ item, areas, onChange }: { item: Item; areas: Area[]; onChange: GoalChange }) {
  const { goals } = useGoals();
  const [picking, setPicking] = useState(false);
  const goal = goals.find((candidate) => candidate.id === item.goal_id);
  const goalArea = goal && areas.find((area) => area.id === goal.area_id);
  return (
    <section aria-label="Goal" className="text-sm">
      {goal ? (
        <div className="flex items-start gap-2">
          <Target className="mt-0.5 size-4 shrink-0" style={{ color: goalArea ? `var(--area-${goalArea.color})` : "var(--muted)" }} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <span className="sr-only">Toward goal </span>
            <Link href={goalHref(goal)} className="break-words font-medium text-navy hover:underline">{goal.goal}</Link>
            {goal.purpose && <p className="whitespace-pre-line break-words text-xs text-muted"><span className="sr-only">Purpose: </span>{goal.purpose}</p>}
          </div>
          {!picking && (
            <button type="button" onClick={() => setPicking(true)} className="shrink-0 text-xs font-medium text-primary hover:underline">Change</button>
          )}
        </div>
      ) : !picking && (
        <div className="flex items-center gap-2">
          <Target className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <p className="text-muted">No goal linked</p>
          <button type="button" onClick={() => setPicking(true)} className="text-xs font-medium text-primary hover:underline">Link goal</button>
        </div>
      )}
      {picking && <div className={goal ? "mt-2" : ""}><GoalPicker item={item} onChange={onChange} /></div>}
    </section>
  );
}

// Which goal's action plan this belongs to. Picking one also sets its area and project.
function GoalPicker({ item, onChange }: { item: Item; onChange: GoalChange }) {
  const { goals } = useGoals();
  const list = goals.filter((g) => g.status === "active" || g.id === item.goal_id);
  return (
    <label className="block">
      <span className={label}>Goal</span>
      <select
        autoFocus
        value={item.goal_id ?? ""}
        onChange={(e) => {
          const g = goals.find((x) => x.id === e.target.value);
          onChange(g?.id ?? null, g ? g.project_id : item.project_id, g ? g.area_id : item.area_id);
        }}
        className={field}
      >
        <option value="">No goal</option>
        {list.map((g) => (
          <option key={g.id} value={g.id}>
            {g.goal}
          </option>
        ))}
      </select>
    </label>
  );
}
