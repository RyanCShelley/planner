"use client";

import { ChevronLeft, Settings2, Sparkles, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { MicButton } from "@/components/mic-button";
import { RichText } from "@/components/rich-text";
import { HelmWheel } from "@/components/ui/helm-working";
import { addDays, nextMonday, today, weekStart } from "@/lib/dates";
import {
  addNotebook, db, deleteNotebook, tickStartStep, mutate, openAskHelm, openTodaysEntry, saveNotebook, seedNotebooks, useAreas, useNotebooks, useNotes,
} from "@/lib/data";
import { fmtFullDate } from "@/lib/fmt";
import { findCommitments, type Commitment } from "@/lib/integrations";
import { stripHtml } from "@/lib/text";
import type { Note, NoteField, NoteKind, Notebook } from "@/lib/types";
import { INBOX_WHEN, inWeek, onDate, type When } from "@/lib/when";

const OTHER = "other";
const shortDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.getDate()}`;
};
const titleDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function NotebooksPage() {
  return <Suspense><Notebooks /></Suspense>;
}

function Notebooks() {
  const params = useSearchParams();
  const router = useRouter();
  const { notebooks, loading: booksLoading } = useNotebooks();
  const { notes } = useNotes();
  const [bookId, setBookId] = useState<string | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState(false); // iPhone: the entry is open full screen
  const [settings, setSettings] = useState(false);
  const seeded = useRef(false);

  // The built-in notebooks are made the first time Notebooks opens.
  useEffect(() => {
    if (!booksLoading && notebooks.length === 0 && !seeded.current) {
      seeded.current = true;
      void seedNotebooks();
    }
  }, [booksLoading, notebooks.length]);

  const book = notebooks.find((b) => b.id === bookId) ?? (bookId === OTHER ? null : notebooks[0] ?? null);
  const current = bookId === OTHER ? OTHER : book?.id ?? null;

  // ?write=devotional (from Start the day) opens today's page in that notebook.
  const write = params.get("write");
  useEffect(() => {
    if (!write || !notebooks.length) return;
    const target = notebooks.find((b) => b.key === write);
    router.replace("/notebooks");
    if (!target) return;
    setBookId(target.id);
    void openTodaysEntry(target, today(), titleDate(today())).then((id) => { if (id) { setNoteId(id); setDetail(true); } });
  }, [write, notebooks, router]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notes) m.set(n.notebook_id ?? OTHER, (m.get(n.notebook_id ?? OTHER) ?? 0) + 1);
    return m;
  }, [notes]);

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => (n.notebook_id ?? OTHER) === current)
      .filter((n) => !q || n.title.toLowerCase().includes(q) || stripHtml(n.body).toLowerCase().includes(q)
        || (n.fields ?? []).some((f) => f.a.toLowerCase().includes(q)))
      .sort((a, b) => (b.entry_date ?? b.created_at.slice(0, 10)).localeCompare(a.entry_date ?? a.created_at.slice(0, 10))
        || b.updated_at.localeCompare(a.updated_at));
  }, [notes, current, query]);

  const active = entries.find((n) => n.id === noteId) ?? (detail ? null : entries[0] ?? null);

  function pick(id: string) {
    setBookId(id);
    setNoteId(null);
    setQuery("");
    setSettings(false);
    setDetail(false);
  }

  async function writeToday() {
    if (!book) return;
    const id = await openTodaysEntry(book, today(), titleDate(today()));
    if (id) { setNoteId(id); setDetail(true); }
  }

  async function newNote() {
    const { data } = await db().from("notes")
      .insert({ title: "Untitled note", body: "", notebook_id: book && current !== OTHER ? book.id : null,
        entry_date: book && current !== OTHER ? today() : null })
      .select("id").single();
    await mutate(Promise.resolve({ error: null }));
    if (data) { setNoteId(data.id); setDetail(true); }
  }

  async function newNotebook() {
    const name = window.prompt("Name the notebook");
    if (!name?.trim()) return;
    const made = await addNotebook(name.trim(), notebooks.length + 1);
    if (made) { pick(made.id); setSettings(true); }
  }

  const books: { id: string; icon: string; name: string; ai?: boolean }[] = [
    ...notebooks.map((b) => ({ id: b.id, icon: b.icon, name: b.name, ai: b.ai_read })),
    { id: OTHER, icon: "🗂", name: "Other notes" },
  ];
  const title = current === OTHER ? "Other notes" : book?.name ?? "Notebooks";

  return (
    <div className="-mx-4 -mt-4 flex flex-col bg-white md:-m-8 lg:grid lg:min-h-[calc(100dvh-56px)] lg:grid-cols-[230px_300px_1fr]">
      {/* Notebooks */}
      <nav aria-label="Notebooks" className={`${detail ? "hidden" : "block"} border-line bg-white px-4 pt-4 lg:block lg:border-r lg:px-3`}>
        <h1 className="text-[26px] font-bold tracking-[-0.8px] text-navy lg:px-2 lg:text-[22px] lg:font-semibold">Notebooks</h1>
        <ul className="mt-3 flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:gap-0.5 lg:overflow-visible">
          {books.map((b) => (
            <li key={b.id} className="shrink-0">
              <button type="button" onClick={() => pick(b.id)} aria-current={current === b.id ? "page" : undefined}
                className={`flex min-h-10 w-full items-center gap-2 whitespace-nowrap rounded-lg px-3 text-left text-sm font-semibold ${current === b.id ? "bg-primary-soft text-primary" : b.id === OTHER ? "text-muted hover:bg-surface-muted" : "text-navy hover:bg-surface-muted"} max-lg:border max-lg:border-line`}>
                <span aria-hidden="true">{b.icon}</span>{b.name}
                <span className="ml-auto pl-2 text-xs font-medium text-muted">{counts.get(b.id) ?? 0}</span>
              </button>
            </li>
          ))}
          <li className="shrink-0">
            <button type="button" onClick={() => void newNotebook()} className="flex min-h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary-soft">
              ＋ New notebook
            </button>
          </li>
        </ul>
        <p className="mt-3 hidden px-2 text-xs leading-relaxed text-muted lg:block">Notes from before Notebooks are in <b>Other notes</b>.</p>
      </nav>

      {/* Entries */}
      <section aria-label={`${title} entries`} className={`${detail ? "hidden" : "flex"} flex-col border-line bg-surface lg:flex lg:border-r`}>
        <header className="space-y-2 px-4 pb-2 pt-4 lg:px-3">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-navy">{title}</h2>
            {book && current !== OTHER && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${book.ai_read ? "bg-success-bg text-success" : "bg-surface-muted text-muted"}`}>
                {book.ai_read ? "Helm reads" : "Private"}
              </span>
            )}
            {book && current !== OTHER && (
              <button type="button" onClick={() => setSettings((s) => !s)} aria-label={`${book.name} settings`} aria-expanded={settings}
                className="ml-auto grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-muted"><Settings2 className="size-4" aria-hidden="true" /></button>
            )}
          </div>
          {settings && book && <NotebookSettings key={book.id} book={book} onDeleted={() => pick(notebooks[0]?.id ?? OTHER)} />}
          <div className="flex gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${title}`} aria-label={`Search ${title}`}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary" />
            {book && current !== OTHER && book.prompts.length > 0 ? (
              <button type="button" onClick={() => void writeToday()} className="whitespace-nowrap rounded-lg bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-hover">
                Write today&apos;s
              </button>
            ) : (
              <button type="button" onClick={() => void newNote()} className="whitespace-nowrap rounded-lg bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-hover">
                ＋ New
              </button>
            )}
          </div>
        </header>
        <ul className="flex-1 overflow-y-auto">
          {entries.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-muted">Nothing here yet.</li>
          )}
          {entries.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => { setNoteId(n.id); setDetail(true); }}
                className={`flex w-full gap-3 border-b border-line px-4 py-3 text-left lg:px-3 ${active?.id === n.id ? "border-l-[3px] border-l-primary bg-primary-soft" : "hover:bg-white"}`}>
                <span className="w-12 shrink-0 text-xs font-semibold text-muted">
                  {n.entry_date ? (n.entry_date === today() ? "Today" : shortDate(n.entry_date)) : new Date(n.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-navy">{n.title}</span>
                  <span className="line-clamp-2 text-xs text-muted">{preview(n) || "Empty"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {/* Entry */}
      <section className={`${detail ? "flex" : "hidden"} min-w-0 flex-col bg-white lg:flex`}>
        {active ? <Entry key={active.id} note={active} book={current === OTHER ? null : book} allNotes={notes} onBack={() => setDetail(false)} />
          : <p className="hidden p-10 text-center text-sm text-muted lg:block">Pick an entry, or write today&apos;s.</p>}
      </section>
    </div>
  );
}

function preview(n: Note) {
  const answered = (n.fields ?? []).find((f) => f.a.trim());
  return answered ? answered.a : stripHtml(n.body);
}

function NotebookSettings({ book, onDeleted }: { book: Notebook; onDeleted: () => void }) {
  const [name, setName] = useState(book.name);
  const [icon, setIcon] = useState(book.icon);
  const [prompts, setPrompts] = useState(book.prompts.join("\n"));
  const save = () => void saveNotebook(book.id, {
    name: name.trim() || book.name, icon: icon.trim() || "📓",
    prompts: prompts.split("\n").map((p) => p.trim()).filter(Boolean).slice(0, 8),
  });
  const [flags, setFlags] = useState({ ai_read: book.ai_read, find_commitments: book.find_commitments });
  const toggle = (key: "ai_read" | "find_commitments", label: string, sub: string) => (
    <label className="flex items-start gap-3 py-1.5">
      <input type="checkbox" checked={flags[key]} className="mt-0.5 size-4 accent-[var(--primary)]"
        onChange={(e) => { const v = e.target.checked; setFlags((f) => ({ ...f, [key]: v })); void saveNotebook(book.id, { [key]: v }); }} />
      <span><span className="block text-sm font-semibold text-navy">{label}</span><span className="block text-xs text-muted">{sub}</span></span>
    </label>
  );
  return (
    <div role="group" aria-label="Notebook settings" className="space-y-2 rounded-xl border border-line bg-white p-3">
      <div className="flex gap-2">
        <input value={icon} onChange={(e) => setIcon(e.target.value)} onBlur={save} aria-label="Icon" className="w-12 rounded-lg border border-line px-2 text-center" />
        <input value={name} onChange={(e) => setName(e.target.value)} onBlur={save} aria-label="Notebook name" className="min-h-9 min-w-0 flex-1 rounded-lg border border-line px-2 text-sm font-semibold" />
      </div>
      <label className="block text-xs font-bold uppercase tracking-wider text-muted">Prompts, one per line
        <textarea value={prompts} onChange={(e) => setPrompts(e.target.value)} onBlur={save} rows={4}
          className="mt-1 w-full rounded-lg border border-line p-2 text-sm font-normal normal-case tracking-normal text-navy" />
      </label>
      {toggle("ai_read", "Helm may read this", "Used for About me › Lately. Never sent whole.")}
      {toggle("find_commitments", "Find commitments", "Helm lists what you committed to; you pick which become tasks.")}
      {!book.key && (
        <button type="button" onClick={() => { if (window.confirm(`Delete ${book.name}? Its entries move to Other notes.`)) { void deleteNotebook(book.id); onDeleted(); } }}
          className="text-xs font-semibold text-danger">Delete notebook</button>
      )}
    </div>
  );
}

function Entry({ note, book, allNotes, onBack }: { note: Note; book: Notebook | null; allNotes: Note[]; onBack: () => void }) {
  const { areas } = useAreas();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [fields, setFields] = useState<NoteField[]>(note.fields ?? []);
  const [kind, setKind] = useState<NoteKind>(note.kind);
  const [areaId, setAreaId] = useState(note.area_id ?? "");
  const [status, setStatus] = useState<"saved" | "saving" | null>(null);
  const dirty = useRef(false);

  // Autosave a moment after typing stops.
  useEffect(() => {
    if (!dirty.current) return;
    setStatus("saving");
    const t = setTimeout(() => {
      void mutate(db().from("notes").update({ title: title.trim() || "Untitled note", body, fields, kind, area_id: areaId || null }).eq("id", note.id))
        .then(() => setStatus("saved"));
      // Writing today's Devotional or Personal development page ticks that Start the day step.
      const step = book?.key === "devotional" || book?.key === "growth" ? book.key : null;
      if (step && note.entry_date === today() && fields.some((f) => f.a.trim())) void tickStartStep(step);
    }, 700);
    return () => clearTimeout(t);
  }, [title, body, fields, kind, areaId, note.id, note.entry_date, book?.key]);

  const edit = <T,>(set: (v: T) => void) => (v: T) => { dirty.current = true; set(v); };
  const setField = (i: number, a: string) => edit(setFields)(fields.map((f, j) => (j === i ? { ...f, a } : f)));
  const text = [...fields.filter((f) => f.a.trim()).map((f) => `${f.q}: ${f.a}`), stripHtml(body)].join("\n").trim();

  async function remove() {
    if (!window.confirm("Delete this entry?")) return;
    await mutate(db().from("notes").delete().eq("id", note.id));
    onBack();
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-8">
        <button type="button" onClick={onBack} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy lg:hidden">
          <ChevronLeft className="size-4" aria-hidden="true" />{book?.name ?? "Other notes"}
        </button>
        <span className="text-xs text-muted" role="status">{status === "saving" ? "Saving…" : status === "saved" ? "Saved" : ""}</span>
        <button type="button" onClick={() => openAskHelm(`Help me reflect on my ${book?.name ?? "note"} entry "${title}":\n${text}`)}
          className="ml-auto inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-primary-soft">
          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />Ask Helm
        </button>
        <button type="button" onClick={() => void remove()} aria-label="Delete entry" className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-bg hover:text-danger">
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mx-auto w-full max-w-[760px] flex-1 px-4 py-6 lg:px-8">
        <p className="text-xs text-muted">
          {note.entry_date ? fmtFullDate(note.entry_date) : `Updated ${new Date(note.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
          {book ? ` · ${book.name}` : ""}{note.source ? ` · from ${note.source}` : ""}
        </p>
        <input value={title} onChange={(e) => edit(setTitle)(e.target.value)} aria-label="Title" placeholder="Title"
          className="mt-1 w-full bg-transparent text-[24px] font-bold tracking-tight text-navy outline-none" />

        {fields.map((f, i) => (
          <div key={i} className="mt-4">
            <div className="mb-1.5 flex items-center gap-2">
              <label htmlFor={`f-${i}`} className="text-[11px] font-bold uppercase tracking-wider text-muted">{f.q}</label>
              <span className="ml-auto"><MicButton label={f.q} onText={(t) => setField(i, f.a.trim() ? `${f.a.trimEnd()} ${t}` : t)} /></span>
            </div>
            <textarea id={`f-${i}`} value={f.a} onChange={(e) => setField(i, e.target.value)} rows={f.a.length > 160 ? 5 : 3}
              placeholder={i === 0 && book?.key === "devotional" ? "The passage, then a short summary" : "Type or tap the mic"}
              className="w-full rounded-xl border border-line bg-white p-3 text-[15px] leading-relaxed text-navy outline-none focus:border-primary" />
          </div>
        ))}

        <div className="mt-5">
          {fields.length > 0 && <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">More notes</p>}
          <div className="rounded-xl border border-line bg-surface/60 p-3">
            <RichText value={body} onChange={edit(setBody)} label="Entry text" placeholder={fields.length ? "Anything else…" : "Write, quote, reflect…"} />
          </div>
        </div>

        {book?.find_commitments && <Commitments text={text} areaId={areaId || null} />}

        {!book && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
            <select value={kind} onChange={(e) => edit(setKind)(e.target.value as NoteKind)} aria-label="Kind" className="min-h-9 rounded-full border border-line bg-surface-muted px-3 text-xs font-medium capitalize">
              {(["note", "quote", "reflection", "recording"] as NoteKind[]).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <select value={areaId} onChange={(e) => edit(setAreaId)(e.target.value)} aria-label="Area" className="min-h-9 rounded-full border border-line bg-surface-muted px-3 text-xs font-medium">
              <option value="">General</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button type="button" onClick={() => void mutate(db().from("items").insert({ title: title.trim() || note.title, notes: body || null, area_id: areaId || null }))}
              className="min-h-9 rounded-full border border-line px-3 text-xs font-medium text-navy hover:bg-primary-soft">Turn into task</button>
            {(note.linked_note_ids ?? []).length > 0 && (
              <span className="text-xs text-muted">Linked: {note.linked_note_ids.map((id) => allNotes.find((n) => n.id === id)?.title).filter(Boolean).join(", ")}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const WHEN_LABEL: Record<NonNullable<Commitment["when"]>, string> = { today: "Today", tomorrow: "Tomorrow", week: "This week", next_week: "Next week" };

function whenPatch(w: Commitment["when"]): When {
  const t = today();
  if (w === "today") return onDate(t);
  if (w === "tomorrow") return onDate(addDays(t, 1));
  if (w === "week") return inWeek(weekStart(t));
  if (w === "next_week") return inWeek(nextMonday(t));
  return INBOX_WHEN;
}

/** Helm lists the commitments in a coaching entry; only the ones he ticks become tasks. */
function Commitments({ text, areaId }: { text: string; areaId: string | null }) {
  const [found, setFound] = useState<Commitment[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);

  async function find() {
    setBusy(true);
    setAdded(0);
    try {
      const list = await findCommitments(text);
      setFound(list);
      setPicked(new Set(list.map((_, i) => i)));
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!found) return;
    const rows = found.filter((_, i) => picked.has(i)).map((c) => ({ title: c.title, area_id: areaId, ...whenPatch(c.when) }));
    if (await mutate(db().from("items").insert(rows))) {
      setAdded(rows.length);
      setFound(null);
    }
  }

  return (
    <section aria-label="Commitments" className="mt-6 rounded-xl border border-line bg-white p-4">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted">Commitments</h3>
        {found && <span className="rounded bg-success-bg px-1.5 py-0.5 text-[11px] font-semibold text-success">Helm found {found.length}</span>}
        <button type="button" onClick={() => void find()} disabled={busy || !text}
          className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-semibold text-navy disabled:opacity-50">
          {busy ? <HelmWheel /> : <Sparkles className="size-3.5 text-primary" aria-hidden="true" />}{found ? "Find again" : "Find commitments"}
        </button>
      </div>
      {added > 0 && <p role="status" className="mt-2 text-sm text-success">✓ Added {added} to Tasks</p>}
      {found && found.length === 0 && <p className="mt-2 text-sm text-muted">Helm didn&apos;t find any commitments.</p>}
      {found && found.length > 0 && (
        <>
          <ul className="mt-2 space-y-1.5">
            {found.map((c, i) => (
              <li key={i}>
                <label className="flex min-h-10 items-center gap-3 rounded-lg border border-line px-3">
                  <input type="checkbox" checked={picked.has(i)} aria-label={c.title} className="size-4 accent-[var(--primary)]"
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
                  <span className="flex-1 text-sm text-navy">{c.title}</span>
                  <span className={`text-xs font-medium ${c.when ? "text-primary" : "text-muted"}`}>{c.when ? WHEN_LABEL[c.when] : "No date"}</span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void add()} disabled={!picked.size}
            className="mt-3 min-h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">
            Add {picked.size} to Tasks
          </button>
        </>
      )}
    </section>
  );
}
