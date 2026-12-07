"use client";

import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { completeItem, db, mutate, useBlocks } from "@/lib/data";
import { addDays, today } from "@/lib/dates";
import { deleteTask, moveTask } from "@/lib/task-moves";
import { INBOX_WHEN, whenLabel, whenOf, type When } from "@/lib/when";
import type { Item, Milestone, Project } from "@/lib/types";
import { EditText } from "./plan-ui";
import { SchedulePicker } from "./schedule-picker";

/** Who new actions belong to: a project (its goal follows by trigger) or a standalone goal. */
export type ActionOwner = { area_id: string | null; project_id?: string | null; goal_id?: string | null };

const menuItem = "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm hover:bg-[var(--primary-soft)]";
const pill = "shrink-0 rounded-md px-2 py-0.5 text-[11px]";

type Pane = "menu" | "title" | "date" | "milestone" | "chunk" | "notes" | "delete";

/**
 * One project action: tick it, click the title to edit, and a ⋯ menu for date, milestone, chunk, notes and delete.
 * The menu is a popover on a Mac and a bottom sheet on iPhone. `show` picks which pills the row carries.
 */
export function ActionRow({ item, milestones, chunks, show }: {
  item: Item;
  milestones: Milestone[];
  chunks: string[];
  show: { milestone?: boolean; chunk?: boolean };
}) {
  const t = today();
  const { blocks } = useBlocks(t, addDays(t, 13));
  const [pane, setPane] = useState<Pane | null>(null);
  const [draft, setDraft] = useState("");
  const milestone = milestones.find((m) => m.id === item.milestone_id);
  const date = whenLabel(whenOf(item), blocks);
  const done = !!item.done_at;
  const save = (patch: Partial<Item>) => mutate(db().from("items").update(patch).eq("id", item.id));
  const open = (next: Pane, value = "") => {
    setDraft(value);
    setPane(next);
  };
  const close = () => setPane(null);

  return (
    <div className="relative flex items-center gap-3 py-2">
      <input
        type="checkbox"
        checked={done}
        disabled={done}
        onChange={() => void completeItem(item.id)}
        aria-label={`Mark ${item.title} complete`}
        className="size-4 shrink-0 cursor-pointer accent-[var(--primary)]"
      />
      <EditText
        value={item.title}
        onSave={(v) => v.trim() && void save({ title: v.trim() })}
        label={`Title of ${item.title}`}
        wrap
        className={`min-w-0 flex-1 resize-none bg-transparent text-sm leading-5 outline-none focus:rounded focus:ring-1 focus:ring-[var(--primary)] ${done ? "text-[var(--muted)] line-through" : "text-[var(--text)]"}`}
      />
      <span className="hidden items-center gap-1.5 sm:flex">
        {show.chunk && item.chunk && <span className={`${pill} bg-[var(--surface-muted)] text-[var(--muted)]`}>{item.chunk}</span>}
        {show.milestone && milestone && (
          <span className={`${pill} bg-[var(--reflection-bg)] text-[var(--reflection)]`}>◆ {milestone.title}</span>
        )}
        {date && <span className={`${pill} bg-[var(--primary-soft)] text-[var(--muted)]`}>{date}</span>}
      </span>
      <button
        type="button"
        onClick={() => (pane ? close() : open("menu"))}
        aria-label={`More for ${item.title}`}
        aria-expanded={!!pane}
        className={`grid size-8 shrink-0 place-items-center rounded-md ${pane ? "bg-[var(--primary-soft)] text-[var(--primary)]" : "text-[var(--muted)] hover:bg-[var(--primary-soft)]"}`}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>

      {pane && (
        <>
          <div className="fixed inset-0 z-40 bg-[var(--navy)]/30 md:bg-transparent" onClick={close} aria-hidden="true" />
          <div
            role="dialog"
            aria-label={`Edit ${item.title}`}
            className="fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-white p-3 pb-8 shadow-xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:w-80 md:rounded-xl md:border md:border-[var(--line)] md:pb-3"
          >
            <p className="px-3 pb-2 pt-1 text-[15px] font-semibold text-[var(--navy)] md:hidden">{item.title}</p>
            {pane === "menu" && (
              <div role="menu">
                <button role="menuitem" type="button" className={menuItem} onClick={() => open("title", item.title)}>Edit title</button>
                <button role="menuitem" type="button" className={menuItem} onClick={() => open("date")}>
                  Date <span className="text-xs text-[var(--muted)]">{date ?? "None"} ›</span>
                </button>
                <button role="menuitem" type="button" className={menuItem} onClick={() => open("milestone")}>
                  Milestone <span className="truncate text-xs text-[var(--muted)]">{milestone?.title ?? "None"} ›</span>
                </button>
                <button role="menuitem" type="button" className={menuItem} onClick={() => open("chunk")}>
                  Move to chunk <span className="truncate text-xs text-[var(--muted)]">{item.chunk ?? "None"} ›</span>
                </button>
                <button role="menuitem" type="button" className={menuItem} onClick={() => open("notes", item.notes ?? "")}>Notes</button>
                <div className="my-1 h-px bg-[var(--line)]" />
                <button role="menuitem" type="button" className={`${menuItem} text-[var(--danger)]`} onClick={() => open("delete")}>Delete action</button>
              </div>
            )}
            {pane === "title" && (
              <TextPane label="Title" value={draft} onChange={setDraft} onCancel={close}
                onSave={async () => { if (draft.trim() && (await save({ title: draft.trim() }))) close(); }} />
            )}
            {pane === "notes" && (
              <TextPane label="Notes" multiline value={draft} onChange={setDraft} onCancel={close}
                onSave={async () => { if (await save({ notes: draft.trim() || null })) close(); }} />
            )}
            {pane === "date" && (
              <SchedulePicker
                autoFocus
                value={whenOf(item)}
                onPick={async (when: When) => { close(); await moveTask(item, when); }}
                onTime={async (when: When) => { close(); await moveTask(item, when); }}
              />
            )}
            {pane === "milestone" && (
              <div role="menu" aria-label="Milestone">
                {milestones.length === 0 && <p className="px-3 py-2 text-xs text-[var(--muted)]">No milestones yet. Add one in Milestones above.</p>}
                {milestones.map((m) => (
                  <button key={m.id} role="menuitemradio" aria-checked={m.id === item.milestone_id} type="button" className={menuItem}
                    onClick={async () => { if (await save({ milestone_id: m.id })) close(); }}>
                    <span className="truncate">{m.title}</span>{m.id === item.milestone_id && <span aria-hidden="true">✓</span>}
                  </button>
                ))}
                {item.milestone_id && (
                  <button role="menuitemradio" aria-checked={false} type="button" className={`${menuItem} text-[var(--muted)]`}
                    onClick={async () => { if (await save({ milestone_id: null })) close(); }}>No milestone</button>
                )}
              </div>
            )}
            {pane === "chunk" && (
              <div role="menu" aria-label="Move to chunk">
                {chunks.filter((c) => c !== item.chunk).map((c) => (
                  <button key={c} role="menuitem" type="button" className={menuItem}
                    onClick={async () => { if (await save({ chunk: c })) close(); }}>{c}</button>
                ))}
                {item.chunk && (
                  <button role="menuitem" type="button" className={`${menuItem} text-[var(--muted)]`}
                    onClick={async () => { if (await save({ chunk: null })) close(); }}>No chunk</button>
                )}
                <form className="flex gap-2 px-1 pt-2" onSubmit={async (e) => {
                  e.preventDefault();
                  const name = draft.trim().slice(0, 80);
                  if (name && (await save({ chunk: name }))) close();
                }}>
                  <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="New chunk…" aria-label="New chunk name" maxLength={80}
                    className="min-h-10 min-w-0 flex-1 rounded-lg border border-[var(--line)] px-2.5 text-base outline-none focus:border-[var(--primary)] md:text-sm" />
                  <button disabled={!draft.trim()} className="rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white disabled:opacity-30">Move</button>
                </form>
              </div>
            )}
            {pane === "delete" && (
              <div className="space-y-3 px-3 py-1">
                <p className="text-sm">Delete “{item.title}”?</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { close(); deleteTask(item); }}
                    className="min-h-10 rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white">Delete</button>
                  <button type="button" onClick={close} className="min-h-10 rounded-lg border border-[var(--line)] px-3 text-xs">Cancel</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function TextPane({ label, value, onChange, onSave, onCancel, multiline }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
  multiline?: boolean;
}) {
  const cls = "w-full rounded-lg border border-[var(--line)] px-2.5 py-2 text-base outline-none focus:border-[var(--primary)] md:text-sm";
  return (
    <form className="space-y-2 px-1" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <label className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        {label}
        {multiline
          ? <textarea autoFocus rows={4} value={value} onChange={(e) => onChange(e.target.value)} className={`${cls} mt-1 font-normal normal-case tracking-normal`} />
          : <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} className={`${cls} mt-1 font-normal normal-case tracking-normal`} />}
      </label>
      <div className="flex gap-2">
        <button className="min-h-10 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white">Save</button>
        <button type="button" onClick={onCancel} className="min-h-10 rounded-lg border border-[var(--line)] px-3 text-xs">Cancel</button>
      </div>
    </form>
  );
}

/** A one-line "+ Add …" row that adds an action with fixed fields (a chunk or a milestone); no date, so it stays on the project. */
export function QuickAdd({ owner, fields, label }: { owner: ActionOwner; fields: Partial<Item>; label: string }) {
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  async function add() {
    const text = title.trim();
    if (!text || saving) return;
    setSaving(true);
    const ok = await mutate(db().from("items").insert({ title: text, ...owner, ...INBOX_WHEN, ...fields }));
    setSaving(false);
    if (ok) setTitle("");
  }
  return (
    <div className="flex items-center gap-2 border-t border-dashed border-[var(--line)] pt-1.5">
      <Plus className="size-4 shrink-0 text-[var(--primary)]" aria-hidden="true" />
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } }}
        aria-label={label}
        placeholder={label}
        className="min-h-9 min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:font-medium placeholder:text-[var(--primary)] md:text-sm"
      />
      {title.trim() && (
        <button type="button" onClick={() => void add()} disabled={saving}
          className="min-h-8 shrink-0 rounded-lg bg-[var(--primary)] px-3 text-xs font-medium text-white disabled:opacity-30">Add</button>
      )}
    </div>
  );
}

/**
 * Project Actions grouped by chunk. Chunks can be renamed, attached to a milestone as a whole, and added to;
 * "New chunk" starts one with its first action. Actions without a chunk sit last under "Other".
 */
export function ProjectActionGroups({ project, items, milestones }: {
  project: Pick<Project, "id" | "area_id">;
  items: Item[];
  milestones: Milestone[];
}) {
  const owner: ActionOwner = { area_id: project.area_id, project_id: project.id };
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(item.chunk ?? "", [...(groups.get(item.chunk ?? "") ?? []), item]);
  const ordered = [...groups.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : 0));
  const chunks = ordered.map(([c]) => c).filter(Boolean);
  const [newChunk, setNewChunk] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      {ordered.map(([chunk, groupItems]) => (
        <ChunkGroup key={chunk || "other"} chunk={chunk} items={groupItems} chunks={chunks} milestones={milestones} owner={owner}
          projectId={project.id} showHeader={!!chunk || ordered.length > 1} />
      ))}
      {newChunk === null ? (
        <button type="button" onClick={() => setNewChunk("")}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--navy)] hover:border-[var(--primary)]">
          <Plus className="size-3.5" aria-hidden="true" /> New chunk
        </button>
      ) : (
        <div className="space-y-1.5 rounded-xl border border-[var(--line)] p-3">
          <input autoFocus value={newChunk} onChange={(e) => setNewChunk(e.target.value)} maxLength={80} aria-label="Chunk name" placeholder="Chunk name"
            className="w-full bg-transparent text-[11px] font-semibold uppercase tracking-wide text-[var(--navy)] outline-none placeholder:text-[var(--muted)]" />
          {newChunk.trim() ? (
            <QuickAdd owner={owner} fields={{ chunk: newChunk.trim() }} label={`Add to ${newChunk.trim()}`} />
          ) : <p className="text-xs text-[var(--muted)]">Name it, then add its first action.</p>}
          <button type="button" onClick={() => setNewChunk(null)} className="min-h-8 text-xs text-[var(--muted)]">Done</button>
        </div>
      )}
    </div>
  );
}

function ChunkGroup({ chunk, items, chunks, milestones, owner, projectId, showHeader }: {
  chunk: string;
  items: Item[];
  chunks: string[];
  milestones: Milestone[];
  owner: ActionOwner;
  projectId: string;
  showHeader: boolean;
}) {
  const [renaming, setRenaming] = useState(false);
  const [attaching, setAttaching] = useState(false);
  // Renaming moves every action carrying this label in the project, done ones too; attaching takes the open ones.
  const rename = (name: string) => mutate(db().from("items").update({ chunk: name.slice(0, 80) }).eq("project_id", projectId).eq("chunk", chunk));
  const attach = (milestoneId: string) =>
    mutate(db().from("items").update({ milestone_id: milestoneId }).eq("project_id", projectId).eq("chunk", chunk).is("done_at", null));

  return (
    <section aria-label={chunk || "Other"}>
      {showHeader && (
        <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          {renaming && chunk ? (
            <EditText value={chunk} label={`Rename ${chunk}`} autoSelect
              onSave={async (v) => { if (v.trim() && (await rename(v.trim()))) setRenaming(false); }}
              className="min-w-0 rounded border border-[var(--primary)] bg-white px-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--navy)] outline-none" />
          ) : (
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">{chunk || "Other"}</h3>
          )}
          {chunk && (
            <>
              <button type="button" onClick={() => setRenaming((v) => !v)} className="min-h-8 text-[11px] font-semibold text-[var(--primary)]">
                {renaming ? "Done" : "Rename"}
              </button>
              {milestones.length > 0 && (
                attaching ? (
                  <select autoFocus aria-label={`Attach ${chunk} to a milestone`} defaultValue=""
                    onChange={async (e) => { if (e.target.value && (await attach(e.target.value))) setAttaching(false); }}
                    onBlur={() => setAttaching(false)}
                    className="rounded-md border border-[var(--line)] bg-white px-1.5 py-1 text-[11px] text-[var(--navy)] outline-none">
                    <option value="" disabled>Pick a milestone…</option>
                    {milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                  </select>
                ) : (
                  <button type="button" onClick={() => setAttaching(true)} className="min-h-8 text-[11px] font-semibold text-[var(--primary)]">
                    Attach chunk to milestone
                  </button>
                )
              )}
            </>
          )}
        </div>
      )}
      <div className="divide-y divide-[var(--line)]">
        {items.map((item) => <ActionRow key={item.id} item={item} milestones={milestones} chunks={chunks} show={{ milestone: true }} />)}
      </div>
      {chunk && <QuickAdd owner={owner} fields={{ chunk }} label={`Add to ${chunk}`} />}
    </section>
  );
}
