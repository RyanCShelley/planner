"use client";

import { stripHtml } from "@/lib/text";
import { useEffect, useMemo, useState } from "react";
import { RichText } from "@/components/rich-text";
import { db, mutate, openAskHelm, useAreas, useNotes } from "@/lib/data";
import type { Note, NoteKind } from "@/lib/types";

const KINDS: { id: "all" | NoteKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "note", label: "Note" },
  { id: "quote", label: "Quote" },
  { id: "reflection", label: "Reflection" },
  { id: "recording", label: "Recording" },
];


export default function NotesPage() {
  const { areas } = useAreas();
  const { notes, loading } = useNotes();

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | NoteKind>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<NoteKind>("note");
  const [areaId, setAreaId] = useState<string>("");
  const [linking, setLinking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const areaById = useMemo(() => new Map(areas.map((a) => [a.id, a])), [areas]);
  const noteById = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (kindFilter !== "all" && n.kind !== kindFilter) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || stripHtml(n.body).toLowerCase().includes(q);
    });
  }, [notes, query, kindFilter]);

  const activeNote: Note | null = filtered.find((n) => n.id === selectedId) ?? filtered[0] ?? null;

  useEffect(() => {
    if (!activeNote) {
      setMobileDetailOpen(false);
      return;
    }
    setSelectedId(activeNote.id);
    setTitle(activeNote.title);
    setBody(activeNote.body);
    setKind(activeNote.kind);
    setAreaId(activeNote.area_id ?? "");
  }, [activeNote?.id]);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 2200);
  }

  async function createNote() {
    const { data } = await db()
      .from("notes")
      .insert({ title: "Untitled note", body: "", kind: kindFilter === "all" ? "note" : kindFilter })
      .select("*")
      .single();
    if (data) {
      setSelectedId(data.id);
      setMobileDetailOpen(true);
      await mutate(Promise.resolve({ error: null }));
    }
  }

  async function saveNote(patch?: Partial<Note>) {
    if (!activeNote) return;
    await mutate(
      db()
        .from("notes")
        .update({
          title: (patch?.title ?? title).trim() || "Untitled note",
          body: patch?.body ?? body,
          kind: patch?.kind ?? kind,
          area_id: patch && "area_id" in patch ? patch.area_id : areaId || null,
          ...(patch?.linked_note_ids ? { linked_note_ids: patch.linked_note_ids } : {}),
        })
        .eq("id", activeNote.id),
    );
  }

  async function turnIntoTask() {
    if (!activeNote) return;
    await mutate(
      db()
        .from("items")
        .insert({
          title: title.trim() || activeNote.title,
          notes: body || null,
          area_id: areaId || null,
        }),
    );
    flash("Created task from note");
  }

  async function linkNote(targetId: string) {
    if (!activeNote || targetId === activeNote.id) return;
    const next = Array.from(new Set([...(activeNote.linked_note_ids ?? []), targetId]));
    setLinking(false);
    await saveNote({ linked_note_ids: next });
  }

  async function unlinkNote(targetId: string) {
    if (!activeNote) return;
    const next = (activeNote.linked_note_ids ?? []).filter((id) => id !== targetId);
    await saveNote({ linked_note_ids: next });
  }

  async function deleteNote() {
    if (!activeNote) return;
    const next = filtered.find((n) => n.id !== activeNote.id);
    await mutate(db().from("notes").delete().eq("id", activeNote.id));
    setSelectedId(next?.id ?? null);
    setMobileDetailOpen(false);
  }

  return (
    <div className="-mx-4 -mt-4 flex flex-col bg-white md:-m-8 lg:grid lg:min-h-[calc(100dvh-56px)] lg:grid-cols-[310px_1fr]">
      {/* Left Pane: Notes List (Full-screen primary view on mobile when not in detail) */}
      <section
        className={`${
          mobileDetailOpen ? "hidden" : "flex"
        } flex-col bg-white lg:flex lg:border-r lg:border-[var(--line)] lg:bg-[var(--surface)]`}
      >
        <header className="space-y-3 bg-white px-4 pb-3 pt-4 lg:border-b lg:border-[var(--line)] lg:p-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[26px] font-bold tracking-[-0.8px] text-[var(--navy)] lg:text-[22px] lg:font-semibold">
              Notes
            </h1>
            <button
              onClick={createNote}
              className="min-h-[40px] whitespace-nowrap rounded-full bg-[var(--primary)] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] lg:min-h-0 lg:px-3.5 lg:font-medium"
            >
              + New Note
            </button>
          </div>
          <div className="relative flex items-center">
            <svg
              viewBox="0 0 24 24"
              className="pointer-events-none absolute left-3 size-4 text-[var(--muted)]"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes & quotes…"
              className="min-h-[44px] w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] py-2 pl-9 pr-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)] focus:bg-white lg:min-h-0 lg:rounded-lg lg:text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button
                key={k.id}
                onClick={() => setKindFilter(k.id)}
                className={`min-h-[34px] whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-medium transition lg:min-h-0 lg:px-2.5 lg:text-[11px] ${
                  kindFilter === k.id
                    ? "bg-[var(--navy)] text-white"
                    : "bg-[var(--primary-soft)] text-[var(--muted)] hover:text-[var(--navy)]"
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3 lg:p-3">
          {!loading && filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center lg:py-10">
              <div className="mb-5 grid size-24 place-items-center rounded-full bg-[var(--surface-muted)] lg:hidden">
                <svg viewBox="0 0 48 48" className="size-12" fill="none">
                  <path d="M24 10v5M16 12l2 4M32 12l-2 4" stroke="var(--sun-strong)" strokeWidth="2.2" strokeLinecap="round" />
                  <path
                    d="M8 18c5 0 11 1.5 16 5 5-3.5 11-5 16-5v19c-5 0-11 1.5-16 5-5-3.5-11-5-16-5V18Z"
                    stroke="var(--primary)"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                  />
                  <path d="M24 23v19" stroke="var(--primary)" strokeWidth="2.2" />
                  <path d="M31 19v10l2.5-2 2.5 2V19" fill="var(--sun-strong)" />
                </svg>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-[var(--navy)] lg:text-sm lg:font-semibold">
                Capture what matters.
              </h2>
              <p className="mt-2 max-w-[260px] text-sm leading-relaxed text-[var(--muted)] lg:text-xs">
                A place for your thoughts, meaningful quotes, ideas and reflections.
              </p>
              <button
                type="button"
                onClick={createNote}
                className="mt-6 min-h-[46px] rounded-full bg-[var(--primary)] px-7 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--primary-hover)] lg:hidden"
              >
                Create your first note
              </button>
            </div>
          ) : (
            filtered.map((n) => {
              const active = activeNote?.id === n.id;
              const area = n.area_id ? areaById.get(n.area_id) : null;
              return (
                <button
                  key={n.id}
                  onClick={() => {
                    setSelectedId(n.id);
                    setMobileDetailOpen(true);
                  }}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[var(--primary)] bg-[var(--surface)] shadow-xs lg:bg-white"
                      : "border-[var(--line)] bg-white hover:border-[var(--line-strong)] lg:border-transparent lg:bg-transparent lg:hover:border-[var(--line)] lg:hover:bg-white/70"
                  }`}
                >
                  <div className="truncate text-sm font-semibold text-[var(--navy)]">{n.title}</div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
                    {stripHtml(n.body) || "Empty note"}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span
                      style={
                        area
                          ? {
                              color: `var(--area-${area.color})`,
                              backgroundColor: `color-mix(in srgb, var(--area-${area.color}) 14%, white)`,
                            }
                          : undefined
                      }
                      className={`rounded px-2 py-0.5 font-medium capitalize ${area ? "" : "bg-[var(--primary-soft)] text-[var(--primary)]"}`}
                    >
                      {n.kind}
                      {area ? ` · ${area.name}` : ""}
                      {n.source ? ` · from ${n.source}` : ""}
                    </span>
                    <span>{new Date(n.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right Pane: Distraction-Free Editorial Note Workspace (Dedicated full-screen detail on mobile) */}
      <section className={`${mobileDetailOpen ? "flex" : "hidden"} flex-col bg-white lg:flex`}>
        {activeNote ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3 lg:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileDetailOpen(false)}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--navy)] lg:hidden"
                >
                  ← Notes
                </button>
                <select
                  value={kind}
                  onChange={(e) => {
                    const next = e.target.value as NoteKind;
                    setKind(next);
                    saveNote({ kind: next });
                  }}
                  className="min-h-[36px] rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium capitalize text-[var(--navy)] outline-none lg:min-h-0"
                >
                  <option value="note">Note</option>
                  <option value="quote">Quote</option>
                  <option value="reflection">Reflection</option>
                  <option value="recording">Recording</option>
                </select>
                <select
                  value={areaId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAreaId(next);
                    saveNote({ area_id: next || null });
                  }}
                  className="min-h-[36px] rounded-full border border-[var(--line)] bg-[var(--surface-muted)] px-3 py-1 text-xs font-medium text-[var(--navy)] outline-none lg:min-h-0"
                >
                  <option value="">General</option>
                  {areas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={turnIntoTask}
                  className="min-h-[36px] whitespace-nowrap rounded-full border border-[var(--line)] bg-white px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)] lg:min-h-0"
                >
                  Turn into Task
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAskHelm(`Help me reflect on or extract actions from my note "${title}":\n${stripHtml(body)}`)}
                  className="min-h-[36px] whitespace-nowrap rounded-full border border-[var(--sun-strong)]/60 bg-[var(--primary-soft)] px-3 py-1 text-xs font-medium text-[var(--navy)] hover:bg-[var(--primary-soft)] lg:min-h-0"
                >
                  ✦ Ask Helm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveNote();
                    flash("Saved");
                  }}
                  className="min-h-[36px] rounded-full bg-[var(--primary)] px-4 py-1 text-xs font-medium text-white hover:bg-[var(--primary-hover)] lg:min-h-0 lg:px-3.5"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={deleteNote}
                  className="grid size-9 place-items-center rounded-full text-xs text-[var(--muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)] lg:size-auto lg:px-2 lg:py-1"
                  title="Delete note"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="mx-auto flex w-full max-w-[740px] flex-1 flex-col px-4 py-6 lg:px-6 lg:py-8">
              <div className="mb-3 text-xs capitalize text-[var(--muted)]">
                {kind}
                {areaId && areaById.get(areaId) ? ` · ${areaById.get(areaId)?.name}` : ""} · Updated{" "}
                {new Date(activeNote.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => saveNote()}
                placeholder="Note title…"
                className="mb-4 w-full bg-transparent text-[24px] font-semibold tracking-tight text-[var(--navy)] outline-none lg:text-[26px]"
              />
              <div className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--surface)]/60 p-4">
                <RichText
                  key={activeNote.id}
                  value={body}
                  onChange={setBody}
                  label="Note body"
                  placeholder="Write, quote, reflect, or dictate with voice…"
                />
              </div>

              {/* Wiki-style Bidirectional Links */}
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-4 text-xs">
                <span className="font-semibold text-[var(--muted)]">Linked:</span>
                {(activeNote.linked_note_ids ?? []).map((lid) => {
                  const target = noteById.get(lid);
                  if (!target) return null;
                  return (
                    <span
                      key={lid}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--primary-soft)] px-2.5 py-1 font-medium text-[var(--navy)]"
                    >
                      <button type="button" onClick={() => setSelectedId(target.id)} className="hover:underline">
                        [[{target.title}]]
                      </button>
                      <button
                        type="button"
                        onClick={() => unlinkNote(lid)}
                        className="text-[var(--muted)] hover:text-[var(--danger)]"
                        aria-label="Unlink"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
                {!linking ? (
                  <button
                    type="button"
                    onClick={() => setLinking(true)}
                    className="rounded-full border border-dashed border-[var(--line-strong)] px-2.5 py-1 text-[var(--muted)] hover:border-[var(--primary)] hover:text-[var(--navy)]"
                  >
                    + Link note
                  </button>
                ) : (
                  <select
                    autoFocus
                    onChange={(e) => e.target.value && linkNote(e.target.value)}
                    onBlur={() => setLinking(false)}
                    className="rounded-lg border border-[var(--line)] bg-white px-2.5 py-1 text-xs outline-none"
                    defaultValue=""
                  >
                    <option value="">Choose note to link…</option>
                    {notes
                      .filter((n) => n.id !== activeNote.id && !(activeNote.linked_note_ids ?? []).includes(n.id))
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="hidden flex-1 place-items-center p-10 text-center lg:grid">
            <div>
              <p className="text-lg font-medium text-[var(--navy)]">Capture what matters.</p>
              <button
                onClick={createNote}
                className="mt-4 rounded-full bg-[var(--primary)] px-4 py-2 text-xs font-medium text-white"
              >
                + New Note
              </button>
            </div>
          </div>
        )}
      </section>

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--navy)] px-4 py-2 text-xs font-medium text-white shadow-xl md:bottom-6">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
