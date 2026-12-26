"use client";

// Devotional and Personal development are talked through with Helm; Coaching and custom journals go one question at a time.
// + Obsidian/Evernote-style Notes drop space.

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  FileText,
  PenLine,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Commitments } from "@/components/commitments";
import { InkEntry } from "@/components/ink-entry";
import { MicButton, VoiceProblem } from "@/components/mic-button";
import { ReflectionNote, ReflectionTalk } from "@/components/reflection/reflection-talk";
import { useReflection } from "@/components/reflection/use-reflection";
import { RichText } from "@/components/rich-text";
import { today } from "@/lib/dates";
import {
  addNotebook,
  db,
  deleteNotebook,
  mutate,
  openAskHelm,
  openTodaysEntry,
  patchTableRows,
  saveNotebook,
  seedNotebooks,
  useAreas,
  useNotebooks,
  useNotes,
} from "@/lib/data";
import { fmtFullDate } from "@/lib/fmt";
import { isBrowserOffline, offlineQueue } from "@/lib/offline-queue";
import { isTalkedThrough } from "@/lib/reflect";
import { htmlLines, stripHtml } from "@/lib/text";
import type { Note, NoteField, NoteKind, Notebook } from "@/lib/types";
import { useUnfinished } from "@/lib/unfinished";
import { useVoice } from "@/lib/use-voice";

const OTHER = "other";

const shortDate = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.getDate()}`;
};
const titleDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export default function NotebooksPage() {
  return (
    <Suspense>
      <Notebooks />
    </Suspense>
  );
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

  // Seed built-in notebooks the first time Notebooks opens.
  useEffect(() => {
    if (!booksLoading && notebooks.length === 0 && !seeded.current) {
      seeded.current = true;
      void seedNotebooks();
    }
  }, [booksLoading, notebooks.length]);

  const book = notebooks.find((b) => b.id === bookId) ?? (bookId === OTHER ? null : notebooks[0] ?? null);
  const current = bookId === OTHER ? OTHER : book?.id ?? null;
  const inkBook = current !== OTHER && book?.ink ? book : null;

  // ?write=devotional (from Morning / Start the day) opens today's guided flow directly.
  const write = params.get("write");
  useEffect(() => {
    if (!write || !notebooks.length) return;
    const target = notebooks.find((b) => b.key === write);
    router.replace("/notebooks");
    if (!target) return;
    setBookId(target.id);
    void openTodaysEntry(target, today(), titleDate(today())).then((id) => {
      if (id) {
        setNoteId(id);
        setDetail(true);
      }
    });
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
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          stripHtml(n.body).toLowerCase().includes(q) ||
          (n.fields ?? []).some((f) => f.a.toLowerCase().includes(q)),
      )
      .sort(
        (a, b) =>
          (b.entry_date ?? b.created_at.slice(0, 10)).localeCompare(a.entry_date ?? a.created_at.slice(0, 10)) ||
          b.updated_at.localeCompare(a.updated_at),
      );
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
    if (id) {
      setNoteId(id);
      setDetail(true);
    }
  }

  async function newNote() {
    const { data } = await db()
      .from("notes")
      .insert({
        title: "Untitled note",
        body: "",
        notebook_id: book && current !== OTHER ? book.id : null,
        entry_date: book && current !== OTHER ? today() : null,
      })
      .select("id")
      .single();
    await mutate(Promise.resolve({ error: null }), "notes");
    if (data) {
      setNoteId(data.id);
      setDetail(true);
    }
  }

  async function newNotebook() {
    const name = window.prompt("Name the notebook");
    if (!name?.trim()) return;
    const made = await addNotebook(name.trim(), notebooks.length + 1);
    if (made) {
      pick(made.id);
      setSettings(true);
    }
  }

  const guidedBooks = notebooks.filter((b) => b.prompts.length > 0 || b.ink);
  const customNoteBooks = notebooks.filter((b) => b.prompts.length === 0 && !b.ink);
  const title = current === OTHER ? "Notes" : book?.name ?? "Notebooks";

  return (
    <div className="-mx-4 -mt-4 flex flex-col bg-white md:-m-8 lg:grid lg:min-h-[calc(100dvh-56px)] lg:grid-cols-[240px_304px_1fr]">
      {/* ================= LEFT SIDEBAR: GUIDED JOURNALS + NOTES ================= */}
      <nav
        aria-label="Notebooks"
        className={`${detail ? "hidden" : "block"} border-line bg-white px-4 pt-4 lg:block lg:border-r lg:px-3`}
      >
        <div className="flex items-center justify-between lg:px-2">
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy lg:text-[22px]">
            Notebooks
          </h1>
        </div>

        {/* Guided Journals */}
        <p className="mt-4 hidden px-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted lg:block">
          Guided journals
        </p>
        <ul className="mt-2 flex gap-1.5 overflow-x-auto pb-2 lg:mt-1.5 lg:flex-col lg:gap-0.5 lg:overflow-visible">
          {guidedBooks.map((b) => (
            <li key={b.id} className="shrink-0">
              <button
                type="button"
                onClick={() => pick(b.id)}
                aria-current={current === b.id ? "page" : undefined}
                className={`flex min-h-10 w-full items-center gap-2 whitespace-nowrap rounded-xl px-3 text-left text-sm font-semibold transition ${
                  current === b.id
                    ? "bg-[#D8EAFC] text-primary"
                    : "text-navy hover:bg-bg"
                } max-lg:border max-lg:border-line`}
              >
                <span aria-hidden="true">{b.icon}</span>
                <span className="truncate">{b.name}</span>
                <span className="ml-auto pl-2 text-xs font-medium tabular-nums text-muted">
                  {counts.get(b.id) ?? 0}
                </span>
              </button>
            </li>
          ))}

          {/* Mobile inline separator for Notes */}
          <li className="shrink-0 lg:hidden">
            <button
              type="button"
              onClick={() => pick(OTHER)}
              aria-current={current === OTHER ? "page" : undefined}
              className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-line px-3 text-left text-sm font-semibold transition ${
                current === OTHER ? "bg-[#D8EAFC] text-primary" : "text-navy hover:bg-bg"
              }`}
            >
              <FileText className="size-4 text-muted" aria-hidden="true" />
              Notes
              <span className="ml-auto pl-2 text-xs font-medium tabular-nums text-muted">
                {counts.get(OTHER) ?? 0}
              </span>
            </button>
          </li>
          {customNoteBooks.map((b) => (
            <li key={`m-${b.id}`} className="shrink-0 lg:hidden">
              <button
                type="button"
                onClick={() => pick(b.id)}
                aria-current={current === b.id ? "page" : undefined}
                className={`flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-line px-3 text-left text-sm font-semibold transition ${
                  current === b.id ? "bg-[#D8EAFC] text-primary" : "text-navy hover:bg-bg"
                }`}
              >
                <span aria-hidden="true">{b.icon}</span>
                {b.name}
                <span className="ml-auto pl-2 text-xs font-medium tabular-nums text-muted">
                  {counts.get(b.id) ?? 0}
                </span>
              </button>
            </li>
          ))}
        </ul>

        {/* Desktop Notes section (Obsidian/Evernote style) */}
        <div className="mt-4 hidden lg:block">
          <p className="px-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted">Notes</p>
          <ul className="mt-1.5 space-y-0.5">
            <li>
              <button
                type="button"
                onClick={() => pick(OTHER)}
                aria-current={current === OTHER ? "page" : undefined}
                className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold transition ${
                  current === OTHER ? "bg-[#D8EAFC] text-primary" : "text-navy hover:bg-bg"
                }`}
              >
                <FileText className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="truncate">Notes</span>
                <span className="ml-auto pl-2 text-xs font-medium tabular-nums text-muted">
                  {counts.get(OTHER) ?? 0}
                </span>
              </button>
            </li>
            {customNoteBooks.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => pick(b.id)}
                  aria-current={current === b.id ? "page" : undefined}
                  className={`flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold transition ${
                    current === b.id ? "bg-[#D8EAFC] text-primary" : "text-navy hover:bg-bg"
                  }`}
                >
                  <span aria-hidden="true">{b.icon}</span>
                  <span className="truncate">{b.name}</span>
                  <span className="ml-auto pl-2 text-xs font-medium tabular-nums text-muted">
                    {counts.get(b.id) ?? 0}
                  </span>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                onClick={() => void newNotebook()}
                className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 text-left text-sm font-semibold text-primary hover:bg-primary-soft"
              >
                <Plus className="size-4" aria-hidden="true" />
                New notebook
              </button>
            </li>
          </ul>
          <p className="mt-4 px-2 text-xs leading-relaxed text-muted">
            Drop thoughts, quotes, and ideas in <b>Notes</b> — or talk through your day&apos;s reading with Helm.
          </p>
        </div>
      </nav>

      {/* ================= MIDDLE PANE: ENTRIES LIST ================= */}
      <section
        aria-label={`${title} entries`}
        className={`${detail ? "hidden" : "flex"} flex-col border-line bg-bg/60 lg:flex lg:border-r`}
      >
        <header className="space-y-2.5 px-4 pb-3 pt-4 lg:px-3.5">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-base font-bold text-navy">{title}</h2>
            {book && current !== OTHER && (
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  book.ai_read ? "bg-success-bg text-success" : "bg-surface-muted text-muted"
                }`}
              >
                {book.ai_read ? "Helm reads" : "Private"}
              </span>
            )}
            {book && current !== OTHER && (
              <button
                type="button"
                onClick={() => setSettings((s) => !s)}
                aria-label={`${book.name} settings`}
                aria-expanded={settings}
                className="ml-auto grid size-8 place-items-center rounded-full text-muted hover:bg-white hover:text-navy"
              >
                <Settings2 className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {settings && book && (
            <NotebookSettings key={book.id} book={book} onDeleted={() => pick(notebooks[0]?.id ?? OTHER)} />
          )}
          <div className="flex gap-2">
            <label className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${title}`}
                aria-label={`Search ${title}`}
                className="min-h-10 w-full rounded-full border border-line bg-white pl-8 pr-3 text-sm outline-none focus:border-primary"
              />
            </label>
            {inkBook ? (
              <button
                type="button"
                onClick={() => void writeToday()}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                <PenLine className="size-3.5" aria-hidden="true" />
                Today&apos;s page
              </button>
            ) : book && current !== OTHER && book.prompts.length > 0 ? (
              <button
                type="button"
                onClick={() => void writeToday()}
                className="shrink-0 whitespace-nowrap rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                Write today&apos;s
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void newNote()}
                className="shrink-0 whitespace-nowrap rounded-full bg-primary px-3.5 text-xs font-semibold text-white hover:bg-primary-hover"
              >
                ＋ New
              </button>
            )}
          </div>
        </header>

        <ul className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-6">
          {entries.length === 0 && (
            <li className="rounded-2xl border border-dashed border-line bg-white/70 px-4 py-10 text-center text-sm text-muted">
              Nothing here yet.
            </li>
          )}
          {entries.map((n) => {
            const isSelected = active?.id === n.id;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    setNoteId(n.id);
                    setDetail(true);
                  }}
                  className={`flex w-full flex-col gap-1 rounded-2xl border px-3.5 py-3 text-left transition ${
                    isSelected
                      ? "border-primary/40 bg-white shadow-[0_2px_8px_rgba(23,101,192,0.08)]"
                      : "border-transparent bg-white/70 hover:border-line hover:bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-navy">{n.title}</span>
                    <span className="shrink-0 text-[11px] font-medium text-muted">
                      {n.entry_date
                        ? n.entry_date === today()
                          ? "Today"
                          : shortDate(n.entry_date)
                        : new Date(n.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </div>
                  <span className="line-clamp-2 text-xs leading-relaxed text-muted">
                    {preview(n) || (inkBook ? "Handwritten, not transcribed yet" : "Empty note")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ================= RIGHT PANE: GUIDED FLOW OR OBSIDIAN/EVERNOTE NOTE ================= */}
      <section className={`${detail ? "flex" : "hidden"} min-w-0 flex-col bg-white lg:flex`}>
        {active && inkBook ? (
          <>
            <InkSummary
              note={active}
              book={inkBook}
              onOpen={() => {
                setNoteId(active.id);
                setDetail(true);
              }}
              onBack={() => setDetail(false)}
            />
            {detail && <InkEntry key={active.id} note={active} book={inkBook} onClose={() => setDetail(false)} />}
          </>
        ) : active ? (
          current !== OTHER && isTalkedThrough(book) && book ? (
            <TalkedEntry key={active.id} note={active} book={book} onBack={() => setDetail(false)} />
          ) : current !== OTHER && book && (book.prompts.length > 0 || (active.fields ?? []).length > 0) ? (
            <GuidedEntry
              key={active.id}
              note={active}
              book={book}
              onBack={() => setDetail(false)}
            />
          ) : (
            <NoteEntry
              key={active.id}
              note={active}
              book={current === OTHER ? null : book}
              allNotes={notes}
              onBack={() => setDetail(false)}
            />
          )
        ) : (
          <div className="hidden flex-1 flex-col items-center justify-center p-10 text-center lg:flex">
            <p className="text-sm font-semibold text-navy">
              {current === OTHER ? "A quiet place to drop thoughts" : `Ready for ${title}?`}
            </p>
            <p className="mt-1 max-w-xs text-xs text-muted">
              {current === OTHER
                ? "Pick a note on the left or start a fresh page."
                : "Pick an earlier entry or start today's guided reflection."}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

/** An ink entry in the list pane (Mac, iPad): its text, and the button that opens the page full screen. */
function InkSummary({
  note,
  book,
  onOpen,
  onBack,
}: {
  note: Note;
  book: Notebook;
  onOpen: () => void;
  onBack: () => void;
}) {
  const text = htmlLines(note.body);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy lg:hidden"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {book.name}
        </button>
        <button
          type="button"
          onClick={onOpen}
          className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover"
        >
          <PenLine className="size-4" aria-hidden="true" />
          Open page
        </button>
      </div>
      <div className="mx-auto w-full max-w-[720px] flex-1 px-4 py-6 lg:px-8">
        <p className="text-xs text-muted">
          {note.entry_date ? fmtFullDate(note.entry_date) : ""} · {book.name}
        </p>
        <h2 className="mt-1 text-[24px] font-bold tracking-tight text-navy">{note.title}</h2>
        {text ? (
          <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-navy">{text}</p>
        ) : (
          <p className="mt-4 text-sm text-muted">Handwritten, not transcribed yet. Open the page and tap Transcribe.</p>
        )}
      </div>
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
  const save = () =>
    void saveNotebook(book.id, {
      name: name.trim() || book.name,
      icon: icon.trim() || "📓",
      prompts: prompts
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 8),
    });
  const [flags, setFlags] = useState({ ai_read: book.ai_read, find_commitments: book.find_commitments });
  const toggle = (key: "ai_read" | "find_commitments", label: string, sub: string) => (
    <label className="flex items-start gap-3 py-1.5">
      <input
        type="checkbox"
        checked={flags[key]}
        className="mt-0.5 size-4 accent-[var(--primary)]"
        onChange={(e) => {
          const v = e.target.checked;
          setFlags((f) => ({ ...f, [key]: v }));
          void saveNotebook(book.id, { [key]: v });
        }}
      />
      <span>
        <span className="block text-sm font-semibold text-navy">{label}</span>
        <span className="block text-xs text-muted">{sub}</span>
      </span>
    </label>
  );
  return (
    <div role="group" aria-label="Notebook settings" className="space-y-2 rounded-2xl border border-line bg-white p-3">
      <div className="flex gap-2">
        <input
          value={icon}
          onChange={(e) => setIcon(e.target.value)}
          onBlur={save}
          aria-label="Icon"
          className="w-12 rounded-lg border border-line px-2 text-center"
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={save}
          aria-label="Notebook name"
          className="min-h-9 min-w-0 flex-1 rounded-lg border border-line px-2 text-sm font-semibold"
        />
      </div>
      <label className="block text-xs font-bold uppercase tracking-wider text-muted">
        Prompts, one per line
        <textarea
          value={prompts}
          onChange={(e) => setPrompts(e.target.value)}
          onBlur={save}
          rows={4}
          className="mt-1 w-full rounded-lg border border-line p-2 text-sm font-normal normal-case tracking-normal text-navy"
        />
      </label>
      {toggle(
        "ai_read",
        "Helm may read this",
        isTalkedThrough(book)
          ? "Helm talks each entry through with you, and uses them for About me › Lately. Off: Helm only asks your questions."
          : "Used for About me › Lately. Never sent whole.",
      )}
      {toggle("find_commitments", "Find commitments", "Helm lists what you committed to; you pick which become tasks.")}
      {!book.key && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm(`Delete ${book.name}? Its entries move to Notes.`)) {
              void deleteNotebook(book.id);
              onDeleted();
            }
          }}
          className="text-xs font-semibold text-danger"
        >
          Delete notebook
        </button>
      )}
    </div>
  );
}

/** Devotional and Personal development: talked through with Helm, then kept as that day's entry. */
function TalkedEntry({ note, book, onBack }: { note: Note; book: Notebook; onBack: () => void }) {
  const r = useReflection({ book, note, day: today() });
  const [title, setTitle] = useState(note.title);
  const earlier = htmlLines(note.body).trim();
  const fullText = [...r.fields.filter((f) => f.a.trim()).map((f) => `${f.q}: ${f.a}`), earlier].filter(Boolean).join("\n");

  async function remove() {
    if (!window.confirm("Delete this entry?")) return;
    await mutate(db().from("notes").delete().eq("id", note.id), "notes");
    onBack();
  }

  return (
    <div data-autosaves className="flex h-[calc(100dvh-56px-env(safe-area-inset-top))] flex-col bg-white max-md:-mb-[calc(6.75rem+env(safe-area-inset-bottom))] md:h-[calc(100dvh-64px)] lg:sticky lg:top-16">
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2.5 lg:px-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 min-w-0 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy lg:hidden"
        >
          <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{book.name}</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => openAskHelm(`Help me reflect on my ${book.name} entry "${title}":\n${fullText}`)}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-primary-soft"
          >
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            Ask Pilot
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            aria-label="Delete entry"
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-bg hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
          {r.canStop && (
            <button
              type="button"
              onClick={r.stopTalking}
              className="min-h-9 whitespace-nowrap rounded-full border border-line px-4 text-xs font-semibold text-primary hover:bg-primary-soft"
            >
              Back to entry
            </button>
          )}
          {r.unsaved && (
            <button
              type="button"
              onClick={() => void r.save()}
              disabled={r.busy !== null}
              className="min-h-9 whitespace-nowrap rounded-full bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
            >
              Save entry
            </button>
          )}
        </div>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-[680px] flex-1 flex-col">
        <div className="shrink-0 px-4 pt-5">
          <p className="text-xs font-medium text-muted">
            {note.entry_date ? fmtFullDate(note.entry_date) : ""} · {book.icon} {book.name}
          </p>
          <input
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              r.rename(e.target.value.trim() || note.title);
            }}
            aria-label="Title"
            placeholder="Title"
            className="mt-1 w-full bg-transparent text-[22px] font-bold tracking-tight text-navy outline-none"
          />
        </div>
        {r.talking ? (
          <ReflectionTalk r={r} />
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
            <ReflectionNote r={r} earlier={earlier} />
            {book.find_commitments && (
              <div className="mt-6">
                <Commitments text={fullText} areaId={note.area_id || null} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Guided journal flow (Coaching and custom notebooks with prompts):
 * Walks through ONE question at a time with plenty of room to write or speak,
 * one single voice mic, no stacked form boxes, and no "More notes" clutter.
 */
function GuidedEntry({
  note,
  book,
  onBack,
}: {
  note: Note;
  book: Notebook;
  onBack: () => void;
}) {
  const [title, setTitle] = useState(note.title);
  const [fields, setFields] = useState<NoteField[]>(() =>
    note.fields?.length ? note.fields : book.prompts.map((q) => ({ q, a: "" })),
  );
  const [status, setStatus] = useState<"saved" | "saving" | "offline" | null>(null);
  const dirty = useRef(false);

  // Start on the first unanswered question (or summary view if all prompts are already answered).
  const initialIndex = useMemo(() => {
    const firstEmpty = fields.findIndex((f) => !f.a.trim());
    return firstEmpty;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [stepIndex, setStepIndex] = useState<number>(initialIndex === -1 ? 0 : initialIndex);
  const [reviewMode, setReviewMode] = useState<boolean>(initialIndex === -1 && fields.length > 0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [unsaved, setUnsaved] = useState(false);
  useUnfinished(unsaved);
  const voice = useVoice({
    place: `answer:${note.id}:${stepIndex}`,
    active: !reviewMode,
    // The words go to the question they were spoken for, after whatever has been typed there since.
    onText: (spoken, place) => {
      const index = Number(place.slice(place.lastIndexOf(":") + 1));
      const before = fields[index]?.a ?? "";
      updateAnswer(index, before.trim() ? `${before.trimEnd()} ${spoken}` : spoken);
    },
  });

  useEffect(() => {
    if (!dirty.current) return;
    setUnsaved(true);
    setStatus("saving");
    const timer = setTimeout(() => {
      const patch = { title: title.trim() || note.title, fields };
      if (isBrowserOffline()) {
        patchTableRows<Note>("notes", (rows) =>
          rows.map((n) => (n.id === note.id ? { ...n, ...patch, updated_at: new Date().toISOString() } : n)),
        );
        offlineQueue.enqueueUpdateNote(note.id, patch);
        setStatus("offline");
        setUnsaved(false);
        return;
      }
      void mutate(
        db()
          .from("notes")
          .update(patch)
          .eq("id", note.id),
        "notes",
      ).then((ok) => {
        setStatus(ok ? "saved" : null); // The data layer shows the error.
        setUnsaved(!ok);
      });
    }, 550);
    return () => clearTimeout(timer);
  }, [title, fields, note.id, note.title]);

  function updateAnswer(index: number, value: string) {
    dirty.current = true;
    setFields((cur) => cur.map((f, j) => (j === index ? { ...f, a: value } : f)));
  }

  function jumpToStep(index: number) {
    setReviewMode(false);
    setStepIndex(index);
    setTimeout(() => textareaRef.current?.focus(), 40);
  }

  async function remove() {
    if (!window.confirm("Delete this entry?")) return;
    await mutate(db().from("notes").delete().eq("id", note.id), "notes");
    onBack();
  }

  const currentField = fields[stepIndex] ?? fields[0];
  const answeredCount = fields.filter((f) => f.a.trim()).length;
  const legacyBody = stripHtml(note.body).trim();
  const fullText = [
    ...fields.filter((f) => f.a.trim()).map((f) => `${f.q}: ${f.a}`),
    legacyBody,
  ]
    .filter(Boolean)
    .join("\n")
    .trim();

  return (
    <div data-autosaves className="flex flex-1 flex-col">
      {/* Top toolbar */}
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy lg:hidden"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {book.name}
        </button>
        <span className="text-xs text-muted" role="status">
          {status === "saving" ? "Saving…" : status === "offline" ? "Saved offline" : status === "saved" ? "Saved" : ""}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {fields.length > 0 && (
            <button
              type="button"
              onClick={() => setReviewMode((v) => !v)}
              className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-line bg-white px-3 text-xs font-semibold text-navy hover:bg-bg"
            >
              {reviewMode ? "Guided" : "Summary"}
            </button>
          )}
          <button
            type="button"
            onClick={() => openAskHelm(`Help me reflect on my ${book.name} entry "${title}":\n${fullText}`)}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-primary-soft"
          >
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            Ask Pilot
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            aria-label="Delete entry"
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-bg hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main conversational stage */}
      <div className="mx-auto flex w-full max-w-[680px] flex-1 flex-col px-4 py-6 lg:px-8">
        <p className="text-xs font-medium text-muted">
          {note.entry_date ? fmtFullDate(note.entry_date) : ""} · {book.icon} {book.name}
        </p>
        <input
          value={title}
          onChange={(e) => {
            dirty.current = true;
            setTitle(e.target.value);
          }}
          aria-label="Title"
          placeholder="Title"
          className="mt-1 w-full bg-transparent text-[22px] font-bold tracking-tight text-navy outline-none"
        />

        {/* Step progress pills */}
        {fields.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Reflection prompts">
            {fields.map((f, i) => {
              const done = Boolean(f.a.trim());
              const isCurrent = !reviewMode && i === stepIndex;
              return (
                <button
                  key={`${f.q}-${i}`}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  onClick={() => jumpToStep(i)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                    isCurrent
                      ? "bg-primary text-white shadow-xs"
                      : done
                        ? "bg-primary-soft text-primary hover:bg-[#D8EAFC]"
                        : "border border-line bg-white text-muted hover:text-navy"
                  }`}
                >
                  {done && !isCurrent && <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />}
                  <span>
                    {i + 1}. {f.q.length > 26 ? `${f.q.slice(0, 25)}…` : f.q}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {reviewMode ? (
          /* ================= READABLE COMPLETED REFLECTION SUMMARY ================= */
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-[0.08em] text-primary">
                Reflection summary · {answeredCount} of {fields.length} answered
              </p>
            </div>
            {fields.map((f, i) => (
              <div
                key={`${f.q}-${i}`}
                className="group rounded-2xl border border-line bg-bg/40 p-4 transition hover:border-primary/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.06em] text-muted">{f.q}</p>
                  <button
                    type="button"
                    onClick={() => jumpToStep(i)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Edit
                  </button>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-navy">
                  {f.a.trim() || <span className="italic text-muted">Skipped — tap Edit to add a thought.</span>}
                </p>
              </div>
            ))}
            {legacyBody && (
              <div className="rounded-2xl border border-line bg-bg/40 p-4">
                <p className="text-xs font-bold uppercase tracking-[0.06em] text-muted">Earlier notes</p>
                <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-navy">{legacyBody}</p>
              </div>
            )}
          </div>
        ) : currentField ? (
          /* ================= ONE-QUESTION-AT-A-TIME CONVERSATIONAL FLOW ================= */
          <div className="mt-6 flex flex-1 flex-col">
            {/* Prior answered questions shown quietly as conversational context above */}
            {fields.slice(0, stepIndex).some((f) => f.a.trim()) && (
              <div className="mb-5 space-y-2.5">
                {fields.slice(0, stepIndex).map((f, i) =>
                  f.a.trim() ? (
                    <button
                      key={`${f.q}-${i}`}
                      type="button"
                      onClick={() => jumpToStep(i)}
                      className="block w-full rounded-2xl border border-line/80 bg-bg/50 px-4 py-3 text-left transition hover:border-primary/40 hover:bg-white"
                    >
                      <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted">{f.q}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-navy">{f.a}</p>
                    </button>
                  ) : null,
                )}
              </div>
            )}

            {/* Current prompt card — generous space to think, write, or dictate */}
            <div className="flex flex-1 flex-col rounded-[24px] border border-line bg-white p-5 shadow-[0_4px_20px_rgba(16,35,55,0.04)] md:p-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-primary">
                  Question {stepIndex + 1} of {fields.length}
                </span>
              </div>
              <label
                htmlFor="guided-prompt-input"
                className="mt-2 block text-[22px] font-bold leading-snug tracking-[-0.02em] text-navy md:text-[26px]"
              >
                {currentField.q}
              </label>

              <textarea
                ref={textareaRef}
                id="guided-prompt-input"
                aria-label={currentField.q}
                value={currentField.a}
                onChange={(e) => updateAnswer(stepIndex, e.target.value)}
                rows={7}
                placeholder="Take your time — write or tap the mic below to speak…"
                className="mt-4 min-h-[190px] w-full flex-1 resize-y bg-transparent text-[16px] leading-relaxed text-navy outline-none placeholder:text-muted/75"
              />

              <VoiceProblem voice={voice} className="mt-3" />
              {/* Single clean footer bar: ONE voice button + Back / Next question */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                <div className="flex items-center gap-2">
                  <MicButton label={`your answer: ${currentField.q}`} voice={voice} />
                  <span className="text-xs text-muted">Speak or type</span>
                </div>

                <div className="flex items-center gap-2">
                  {stepIndex > 0 && (
                    <button
                      type="button"
                      onClick={() => jumpToStep(stepIndex - 1)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-xs font-semibold text-navy hover:bg-bg"
                    >
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      Back
                    </button>
                  )}
                  {stepIndex < fields.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => jumpToStep(stepIndex + 1)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-primary-hover"
                    >
                      Next question
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReviewMode(true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(23,101,192,0.22)] hover:bg-primary-hover"
                    >
                      <Check className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
                      Finish reflection
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {book.find_commitments && (
          <div className="mt-6">
            <Commitments text={fullText} areaId={note.area_id || null} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Obsidian / Evernote–style freeform Note editor:
 * Clean full-page canvas to drop thoughts, dictate ideas, tag an area, or turn a thought into a task.
 */
function NoteEntry({
  note,
  book,
  allNotes,
  onBack,
}: {
  note: Note;
  book: Notebook | null;
  allNotes: Note[];
  onBack: () => void;
}) {
  const { areas } = useAreas();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [kind, setKind] = useState<NoteKind>(note.kind);
  const [areaId, setAreaId] = useState(note.area_id ?? "");
  const [status, setStatus] = useState<"saved" | "saving" | "offline" | null>(null);
  const dirty = useRef(false);
  const [unsaved, setUnsaved] = useState(false);
  useUnfinished(unsaved);
  const addText = useRef<((text: string) => void) | null>(null);
  const voice = useVoice({
    place: `note:${note.id}`,
    onText: (spoken) => {
      if (!addText.current) return false;
      addText.current(spoken);
    },
  });

  useEffect(() => {
    if (!dirty.current) return;
    setUnsaved(true);
    setStatus("saving");
    const timer = setTimeout(() => {
      const patch = { title: title.trim() || "Untitled note", body, kind, area_id: areaId || null };
      if (isBrowserOffline()) {
        patchTableRows<Note>("notes", (rows) =>
          rows.map((n) => (n.id === note.id ? { ...n, ...patch, updated_at: new Date().toISOString() } : n)),
        );
        offlineQueue.enqueueUpdateNote(note.id, patch);
        setStatus("offline");
        setUnsaved(false);
        return;
      }
      void mutate(
        db()
          .from("notes")
          .update(patch)
          .eq("id", note.id),
        "notes",
      ).then((ok) => {
        setStatus(ok ? "saved" : null); // The data layer shows the error.
        setUnsaved(!ok);
      });
    }, 550);
    return () => clearTimeout(timer);
  }, [title, body, kind, areaId, note.id]);

  const edit = <T,>(setter: (v: T) => void) => (v: T) => {
    dirty.current = true;
    setter(v);
  };

  async function remove() {
    if (!window.confirm("Delete this note?")) return;
    await mutate(db().from("notes").delete().eq("id", note.id), "notes");
    onBack();
  }

  return (
    <div data-autosaves className="flex flex-1 flex-col">
      {/* Slim Obsidian/Evernote top bar */}
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy lg:hidden"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {book?.name ?? "Notes"}
        </button>
        <span className="text-xs text-muted" role="status">
          {status === "saving" ? "Saving…" : status === "offline" ? "Saved offline" : status === "saved" ? "Saved" : ""}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <MicButton label="into note" voice={voice} />
          <button
            type="button"
            onClick={() => openAskHelm(`Help me think through my note "${title}":\n${stripHtml(body)}`)}
            className="inline-flex min-h-9 items-center gap-1 whitespace-nowrap rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-primary-soft"
          >
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            Ask Pilot
          </button>
          <button
            type="button"
            onClick={() => void remove()}
            aria-label="Delete entry"
            className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-bg hover:text-danger"
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <VoiceProblem voice={voice} className="mx-4 mt-3 lg:mx-8" />

      {/* Distraction-free note canvas */}
      <div className="mx-auto flex w-full max-w-[740px] flex-1 flex-col px-5 py-7 lg:px-10">
        <input
          value={title}
          onChange={(e) => edit(setTitle)(e.target.value)}
          aria-label="Title"
          placeholder="Untitled note"
          className="w-full bg-transparent text-[28px] font-bold leading-tight tracking-[-0.02em] text-navy outline-none placeholder:text-muted/60"
        />

        {/* Subtle Obsidian-style properties strip */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-line/80 pb-4 text-xs text-muted">
          <span>
            {note.entry_date
              ? fmtFullDate(note.entry_date)
              : `Updated ${new Date(note.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`}
          </span>
          {book && <span>· {book.name}</span>}
          {note.source && <span>· from {note.source}</span>}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <select
              value={kind}
              onChange={(e) => edit(setKind)(e.target.value as NoteKind)}
              aria-label="Kind"
              className="h-8 rounded-full border border-line bg-bg/60 px-2.5 text-xs font-medium capitalize text-navy"
            >
              {(["note", "quote", "reflection", "recording"] as NoteKind[]).map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
            <select
              value={areaId}
              onChange={(e) => edit(setAreaId)(e.target.value)}
              aria-label="Area"
              className="h-8 rounded-full border border-line bg-bg/60 px-2.5 text-xs font-medium text-navy"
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
              onClick={() =>
                void mutate(
                  db().from("items").insert({
                    title: title.trim() || note.title,
                    notes: body || null,
                    area_id: areaId || null,
                  }),
                  "items",
                )
              }
              className="h-8 rounded-full border border-line bg-white px-3 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft"
            >
              Turn into task
            </button>
          </div>
        </div>

        <div className="mt-5 flex-1 text-[16px] leading-relaxed">
          <RichText
            value={body}
            onChange={edit(setBody)}
            label="Entry text"
            voicePlace={note.id}
            addText={addText}
            placeholder="Start writing, drop a thought, quote, or outline…"
          />
        </div>

        {(note.linked_note_ids ?? []).length > 0 && (
          <p className="mt-6 border-t border-line pt-3 text-xs text-muted">
            Linked:{" "}
            {note.linked_note_ids
              .map((id) => allNotes.find((n) => n.id === id)?.title)
              .filter(Boolean)
              .join(", ")}
          </p>
        )}
      </div>
    </div>
  );
}
