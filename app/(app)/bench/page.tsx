"use client";

import { useEffect, useMemo, useState } from "react";
import { RichText } from "@/components/rich-text";
import { db, mutate, openAskHelm, useAreas, useNotes } from "@/lib/data";
import type { Note, NoteKind } from "@/lib/types";

const KINDS: { id: "all" | NoteKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "note", label: "Note" },
  { id: "quote", label: "Quote" },
  { id: "reflection", label: "Reflection" },
];

function stripHtml(html: string) {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export default function NotesPage() {
  const { areas } = useAreas();
  const { notes, loading } = useNotes();

  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | NoteKind>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
    if (!activeNote) return;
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
  }

  return (
    <div className="-m-5 grid min-h-[calc(100dvh-56px)] grid-cols-1 bg-white md:-m-8 lg:grid-cols-[310px_1fr]">
      {/* Left Pane: Searchable & Filterable Notes List */}
      <section className="flex flex-col border-b border-[#E4E7E5] bg-[#FAFAF8] lg:border-b-0 lg:border-r">
        <header className="space-y-3 border-b border-[#E4E7E5] bg-white p-4">
          <div className="flex items-center justify-between">
            <h1 className="text-[22px] font-semibold tracking-[-0.6px] text-[#0B2436]">Notes</h1>
            <button
              onClick={createNote}
              className="rounded-full bg-[#1F4D45] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#286459]"
            >
              + New Note
            </button>
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes & quotes…"
            className="w-full rounded-lg border border-[#E4E7E5] bg-[#FAFAF8] px-3 py-2 text-xs text-[#252825] outline-none focus:border-[#1F4D45] focus:bg-white"
          />
          <div className="flex flex-wrap gap-1">
            {KINDS.map((k) => (
              <button
                key={k.id}
                onClick={() => setKindFilter(k.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  kindFilter === k.id
                    ? "bg-[#0B2436] text-white"
                    : "bg-[#F3F6F5] text-[#64716D] hover:text-[#0B2436]"
                }`}
              >
                {k.label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {!loading && filtered.length === 0 ? (
            <div className="px-3 py-10 text-center text-xs text-[#64716D]">No notes yet. Create your first note above.</div>
          ) : (
            filtered.map((n) => {
              const active = activeNote?.id === n.id;
              const area = n.area_id ? areaById.get(n.area_id) : null;
              return (
                <button
                  key={n.id}
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#1F4D45] bg-white shadow-xs"
                      : "border-transparent bg-transparent hover:border-[#E4E7E5] hover:bg-white/70"
                  }`}
                >
                  <div className="truncate text-sm font-semibold text-[#0B2436]">{n.title}</div>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#64716D]">
                    {stripHtml(n.body) || "Empty note"}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#64716D]">
                    <span className="rounded bg-[#EAF1EF] px-2 py-0.5 font-medium capitalize text-[#1F4D45]">
                      {n.kind}
                      {area ? ` · ${area.name}` : ""}
                    </span>
                    <span>{new Date(n.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Right Pane: Distraction-Free Editorial Note Workspace */}
      <section className="flex flex-col bg-white">
        {activeNote ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E7E5] px-6 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={kind}
                  onChange={(e) => {
                    const next = e.target.value as NoteKind;
                    setKind(next);
                    saveNote({ kind: next });
                  }}
                  className="rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-1 text-xs font-medium capitalize text-[#0B2436] outline-none"
                >
                  <option value="note">Note</option>
                  <option value="quote">Quote</option>
                  <option value="reflection">Reflection</option>
                </select>
                <select
                  value={areaId}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAreaId(next);
                    saveNote({ area_id: next || null });
                  }}
                  className="rounded-full border border-[#E4E7E5] bg-[#F8F8F6] px-3 py-1 text-xs font-medium text-[#0B2436] outline-none"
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
                  className="rounded-full border border-[#E4E7E5] bg-white px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F3F6F5]"
                >
                  Turn into Task
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openAskHelm(`Help me reflect on or extract actions from my note "${title}":\n${stripHtml(body)}`)}
                  className="rounded-full border border-[#B69B6C]/60 bg-[#F8F5EF] px-3 py-1 text-xs font-medium text-[#0B2436] hover:bg-[#F2ECE0]"
                >
                  ✦ Ask Helm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveNote();
                    flash("Saved");
                  }}
                  className="rounded-full bg-[#1F4D45] px-3.5 py-1 text-xs font-medium text-white hover:bg-[#286459]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={deleteNote}
                  className="rounded-full px-2 py-1 text-xs text-[#64716D] hover:text-[#B4422D]"
                  title="Delete note"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="mx-auto flex w-full max-w-[740px] flex-1 flex-col px-6 py-8">
              <div className="mb-3 text-xs capitalize text-[#64716D]">
                {kind}
                {areaId && areaById.get(areaId) ? ` · ${areaById.get(areaId)?.name}` : ""} · Updated{" "}
                {new Date(activeNote.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => saveNote()}
                placeholder="Note title…"
                className="mb-4 w-full bg-transparent font-serif text-[26px] font-semibold tracking-tight text-[#0B2436] outline-none"
              />
              <div className="flex-1 rounded-xl border border-[#E4E7E5] bg-[#FAFAF8]/60 p-4">
                <RichText
                  key={activeNote.id}
                  value={body}
                  onChange={setBody}
                  label="Note body"
                  placeholder="Write, quote, reflect, or dictate with voice…"
                />
              </div>

              {/* Wiki-style Bidirectional Links */}
              <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#E4E7E5] pt-4 text-xs">
                <span className="font-semibold text-[#64716D]">Linked:</span>
                {(activeNote.linked_note_ids ?? []).map((lid) => {
                  const target = noteById.get(lid);
                  if (!target) return null;
                  return (
                    <span
                      key={lid}
                      className="inline-flex items-center gap-1 rounded-full border border-[#DCD5C3] bg-[#F8F5EF] px-2.5 py-1 font-medium text-[#0B2436]"
                    >
                      <button type="button" onClick={() => setSelectedId(target.id)} className="hover:underline">
                        [[{target.title}]]
                      </button>
                      <button
                        type="button"
                        onClick={() => unlinkNote(lid)}
                        className="text-[#64716D] hover:text-[#B4422D]"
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
                    className="rounded-full border border-dashed border-[#DCD5C3] px-2.5 py-1 text-[#64716D] hover:border-[#1F4D45] hover:text-[#0B2436]"
                  >
                    + Link note
                  </button>
                ) : (
                  <select
                    autoFocus
                    onChange={(e) => e.target.value && linkNote(e.target.value)}
                    onBlur={() => setLinking(false)}
                    className="rounded-lg border border-[#E4E7E5] bg-white px-2.5 py-1 text-xs outline-none"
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
          <div className="grid flex-1 place-items-center p-10 text-center">
            <div>
              <p className="font-serif text-lg font-medium text-[#0B2436]">Your Notes &amp; Quotes</p>
              <button
                onClick={createNote}
                className="mt-4 rounded-full bg-[#1F4D45] px-4 py-2 text-xs font-medium text-white"
              >
                + New Note
              </button>
            </div>
          </div>
        )}
      </section>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0B2436] px-4 py-2 text-xs font-medium text-white shadow-xl">
          ✓ {toast}
        </div>
      )}
    </div>
  );
}
