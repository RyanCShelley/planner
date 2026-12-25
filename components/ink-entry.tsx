"use client";

// Sunday notebook (0054): a full-screen handwriting page for Apple Pencil, with the transcribed text beside it.
// Only the Pencil (or a mouse) draws; fingers and palms scroll, unless "Finger draws" is on.

import { ChevronLeft, Eraser, FilePlus2, Hand, Highlighter, Redo2, Sparkles, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Commitments } from "@/components/commitments";
import { RichText } from "@/components/rich-text";
import { HelmWheel } from "@/components/ui/helm-working";
import { db, mutate, openAskHelm } from "@/lib/data";
import { fmtFullDate } from "@/lib/fmt";
import {
  backupInk, clearInkBackup, drawPage, drawStroke, HIGHLIGHT, HIGHLIGHT_W, INK_COLORS, INK_LINE, INK_MARGIN, INK_PAGE_H, INK_PAGE_W,
  pageHasInk, pageToBlob, PEN_W, readInkBackup, strokesHit,
} from "@/lib/ink";
import { transcribeInk } from "@/lib/integrations";
import { htmlLines, stripHtml } from "@/lib/text";
import type { InkPage, InkStroke, Note, Notebook } from "@/lib/types";

type Tool = "pen" | "highlighter" | "eraser";
type View = "ink" | "split" | "text";
type Status = "saving" | "saved" | "local" | null;

const blankPage = (): InkPage => ({ strokes: [] });

function useWide() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

export function InkEntry({ note, book, onClose }: { note: Note; book: Notebook; onClose: () => void }) {
  const wide = useWide();
  const [pages, setPages] = useState<InkPage[] | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<keyof typeof INK_COLORS>("black");
  const [finger, setFinger] = useState(false);
  const [view, setView] = useState<View>("ink");
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [transcribedAt, setTranscribedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inkStatus, setInkStatus] = useState<Status>(null);
  const [textStatus, setTextStatus] = useState<Status>(null);
  const past = useRef<InkPage[][]>([]);
  const future = useRef<InkPage[][]>([]);
  const [, setHistoryTick] = useState(0);
  const pagesRef = useRef<InkPage[] | null>(null);
  const version = useRef(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textDirty = useRef(false);

  // Load the strokes; a newer local backup (saved while offline) wins over the server copy.
  useEffect(() => {
    let live = true;
    void db().from("note_ink").select("pages,transcribed_at,updated_at").eq("note_id", note.id).maybeSingle().then(({ data }) => {
      if (!live) return;
      const server = data as { pages: InkPage[]; transcribed_at: string | null; updated_at: string } | null;
      const local = readInkBackup(note.id);
      const useLocal = local && (!server || local.at > Date.parse(server.updated_at));
      const loaded = useLocal ? local.pages : server?.pages?.length ? server.pages : [blankPage()];
      pagesRef.current = loaded;
      setPages(loaded);
      setTranscribedAt(server?.transcribed_at ?? null);
      if (server?.transcribed_at && stripHtml(note.body).trim()) setView(window.matchMedia("(min-width: 900px)").matches ? "split" : "ink");
      if (useLocal) scheduleSave(0);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  const saveInk = useCallback(async () => {
    const current = pagesRef.current;
    if (!current) return;
    const v = version.current;
    setInkStatus("saving");
    const { error } = await db().from("note_ink").upsert({ note_id: note.id, pages: current }, { onConflict: "note_id" });
    if (error) {
      setInkStatus("local"); // the backup holds it; try again shortly
      saveTimer.current = setTimeout(() => void saveInk(), 10_000);
      return;
    }
    if (v === version.current) clearInkBackup(note.id);
    setInkStatus("saved");
  }, [note.id]);

  function scheduleSave(delay = 1200) {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void saveInk(), delay);
  }

  // Save right away when the page is hidden or the entry closes.
  useEffect(() => {
    const flush = () => { if (saveTimer.current) { clearTimeout(saveTimer.current); void saveInk(); } };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", flush); flush(); };
  }, [saveInk]);

  function commit(next: InkPage[]) {
    if (pagesRef.current) past.current = [...past.current.slice(-99), pagesRef.current];
    future.current = [];
    apply(next);
  }
  function apply(next: InkPage[]) {
    pagesRef.current = next;
    version.current += 1;
    setPages(next);
    setHistoryTick((t) => t + 1);
    backupInk(note.id, next);
    scheduleSave();
  }
  function undo() {
    const prev = past.current.pop();
    if (!prev || !pagesRef.current) return;
    future.current.push(pagesRef.current);
    apply(prev);
  }
  function redo() {
    const next = future.current.pop();
    if (!next || !pagesRef.current) return;
    past.current.push(pagesRef.current);
    apply(next);
  }
  const setPage = (i: number, page: InkPage) => pagesRef.current && commit(pagesRef.current.map((p, j) => (j === i ? page : p)));
  const addPage = () => pagesRef.current && commit([...pagesRef.current, blankPage()]);

  // The text autosaves like any entry.
  useEffect(() => {
    if (!textDirty.current) return;
    setTextStatus("saving");
    const t = setTimeout(() => {
      void mutate(db().from("notes").update({ title: title.trim() || note.title, body }).eq("id", note.id)).then((ok) => setTextStatus(ok ? "saved" : null));
    }, 700);
    return () => clearTimeout(t);
  }, [title, body, note.id, note.title]);
  const editTitle = (v: string) => { textDirty.current = true; setTitle(v); };
  const editBody = (v: string) => { textDirty.current = true; setBody(v); };

  const inked = (pages ?? []).filter(pageHasInk);
  async function transcribe() {
    if (!inked.length || busy) return;
    if (stripHtml(body).trim() && !window.confirm("Replace the text with a fresh transcription? Changes you made to the text will be lost.")) return;
    setBusy(true);
    try {
      const blobs = (await Promise.all(inked.map(pageToBlob))).filter((b): b is Blob => !!b);
      const r = await transcribeInk(blobs);
      textDirty.current = true;
      setBody(r.html);
      if (r.title && (title.startsWith(`${book.name} · `) || !title.trim())) setTitle(r.title);
      const at = new Date().toISOString();
      setTranscribedAt(at);
      await db().from("note_ink").upsert({ note_id: note.id, pages: pagesRef.current ?? [], transcribed_at: at }, { onConflict: "note_id" });
      setView(wide ? "split" : "text");
    } catch {
      /* transcribeInk showed the error */
    } finally {
      setBusy(false);
    }
  }

  const showInk = view !== "text";
  const showText = view === "text" || (view === "split" && wide);
  const status = inkStatus === "local" ? "Saved on this device, will sync" : inkStatus === "saving" || textStatus === "saving" ? "Saving…"
    : inkStatus === "saved" || textStatus === "saved" ? "Saved" : "";
  const count = pages?.length ?? 0;

  const toolBtn = (t: Tool, label: string, icon: React.ReactNode) => (
    <button type="button" onClick={() => setTool(t)} aria-label={label} aria-pressed={tool === t} title={label}
      className={`grid size-9 place-items-center rounded-lg ${tool === t ? "bg-white text-navy shadow-sm" : "text-muted hover:text-navy"}`}>{icon}</button>
  );
  const colorBtn = (c: keyof typeof INK_COLORS) => (
    <button type="button" onClick={() => { setColor(c); setTool("pen"); }} aria-label={`${c[0].toUpperCase()}${c.slice(1)} ink`} aria-pressed={tool === "pen" && color === c}
      className={`grid size-9 place-items-center rounded-lg ${tool === "pen" && color === c ? "bg-white shadow-sm" : ""}`}>
      <span className="size-4 rounded-full" style={{ background: INK_COLORS[c] }} />
    </button>
  );
  const viewBtn = (v: View, label: string) => (
    <button type="button" onClick={() => setView(v)} aria-pressed={view === v}
      className={`h-8 rounded-lg px-2.5 text-xs font-semibold ${view === v ? "bg-white text-navy shadow-sm" : "text-muted"}`}>{label}</button>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label={`${book.name} page`} className="fixed inset-0 z-[45] flex flex-col bg-white pt-[env(safe-area-inset-top)]">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3 py-2 md:px-4">
        <button type="button" onClick={onClose} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-sm font-semibold text-navy">
          <ChevronLeft className="size-4" aria-hidden="true" />{book.name}
        </button>
        <div className="min-w-0 flex-1 basis-40">
          <input value={title} onChange={(e) => editTitle(e.target.value)} aria-label="Title"
            className="w-full truncate bg-transparent text-[15px] font-bold text-navy outline-none" />
          <p className="truncate text-xs text-muted">
            {note.entry_date ? fmtFullDate(note.entry_date) : ""} · {count} {count === 1 ? "page" : "pages"}
            <span role="status">{status ? ` · ${status}` : ""}</span>
          </p>
        </div>
        <div className="order-last flex w-full items-center justify-between gap-2 lg:order-none lg:w-auto">
        {showInk && (
          <div role="toolbar" aria-label="Pen tools" className="flex items-center gap-0.5 rounded-xl bg-surface-muted p-1">
            {colorBtn("black")}
            {colorBtn("blue")}
            {toolBtn("highlighter", "Highlighter", <Highlighter className="size-4" aria-hidden="true" />)}
            {toolBtn("eraser", "Eraser", <Eraser className="size-4" aria-hidden="true" />)}
            <span className="mx-1 h-6 w-px bg-line-strong" />
            <button type="button" onClick={undo} disabled={!past.current.length} aria-label="Undo" className="grid size-9 place-items-center rounded-lg text-muted disabled:opacity-40"><Undo2 className="size-4" aria-hidden="true" /></button>
            <button type="button" onClick={redo} disabled={!future.current.length} aria-label="Redo" className="grid size-9 place-items-center rounded-lg text-muted disabled:opacity-40"><Redo2 className="size-4" aria-hidden="true" /></button>
            <button type="button" onClick={() => setFinger((f) => !f)} aria-label="Finger draws" aria-pressed={finger} title="Finger draws (off: only the Pencil writes)"
              className={`grid size-9 place-items-center rounded-lg ${finger ? "bg-white text-navy shadow-sm" : "text-muted"}`}><Hand className="size-4" aria-hidden="true" /></button>
          </div>
        )}
        <div className="flex items-center gap-0.5 rounded-xl bg-surface-muted p-1" role="group" aria-label="View">
          {viewBtn("ink", "Ink")}
          {wide && viewBtn("split", "Ink + Text")}
          {viewBtn("text", "Text")}
        </div>
        </div>
        <button type="button" onClick={() => void transcribe()} disabled={busy || !inked.length}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-50">
          {busy ? <HelmWheel /> : <Sparkles className="size-4" aria-hidden="true" />}{busy ? "Reading…" : transcribedAt ? "Transcribe again" : "Transcribe"}
        </button>
      </header>

      <div className={`grid min-h-0 flex-1 ${showInk && showText ? "grid-cols-2" : "grid-cols-1"}`}>
        {showInk && (
          <div className="min-h-0 overflow-y-auto overscroll-contain bg-surface-muted px-2 py-3 md:px-6 md:py-5" data-testid="ink-pages">
            {pages === null ? <p className="p-10 text-center text-sm text-muted">Opening…</p> : (
              <div className="mx-auto flex max-w-[1000px] flex-col gap-4">
                {pages.map((p, i) => (
                  <InkCanvas key={i} index={i} page={p} tool={tool} color={INK_COLORS[color]} finger={finger} onChange={(np) => setPage(i, np)} />
                ))}
                <button type="button" onClick={addPage}
                  className="mx-auto mb-6 inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold text-navy">
                  <FilePlus2 className="size-4" aria-hidden="true" />Add a page
                </button>
              </div>
            )}
          </div>
        )}
        {showText && (
          <div className={`min-h-0 overflow-y-auto px-4 py-5 md:px-7 ${showInk ? "border-l border-line" : ""}`}>
            <div className="mx-auto max-w-[760px]">
              {transcribedAt ? (
                <p className="flex items-center gap-2 rounded-lg bg-success-bg px-3 py-2 text-xs font-semibold text-success">
                  ✓ Transcribed {new Date(transcribedAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  <span className="ml-auto font-normal">Words marked (?) are worth a check</span>
                </p>
              ) : (
                <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs text-muted">Not transcribed yet. Write on the page, then tap Transcribe.</p>
              )}
              <div className="mt-4 rounded-xl border border-line bg-surface/60 p-3">
                <RichText value={body} onChange={editBody} label="Transcribed text" placeholder="The transcription lands here. You can edit it." />
              </div>
              <div className="mt-3 flex">
                <button type="button" onClick={() => openAskHelm(`Help me reflect on my ${book.name} notes "${title}":\n${htmlLines(body)}`)}
                  disabled={!stripHtml(body).trim()}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line px-3 text-xs font-semibold text-navy hover:bg-primary-soft disabled:opacity-50">
                  <Sparkles className="size-3.5 text-primary" aria-hidden="true" />Ask Helm
                </button>
              </div>
              {book.find_commitments && <Commitments text={htmlLines(body)} areaId={null} />}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InkCanvas({ page, index, tool, color, finger, onChange }: {
  page: InkPage; index: number; tool: Tool; color: string; finger: boolean; onChange: (page: InkPage) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0);
  const drawing = useRef<{ id: number; stroke: InkStroke | null; erased: Set<number> } | null>(null);
  const fingerRef = useRef(finger);
  fingerRef.current = finger;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const redraw = useCallback((erased?: Set<number>) => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx || !w) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    drawPage(ctx, erased?.size ? { strokes: page.strokes.filter((_, i) => !erased.has(i)) } : page, w / INK_PAGE_W);
  }, [page, w]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr);
    c.height = Math.round(w * (INK_PAGE_H / INK_PAGE_W) * dpr);
    redraw();
  }, [w, redraw]);

  // iPadOS scrolls on a Pencil drag unless the touch is cancelled; fingers still scroll.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const stop = (e: TouchEvent) => {
      const t = e.changedTouches[0] as Touch & { touchType?: string };
      if (t?.touchType === "stylus" || fingerRef.current) e.preventDefault();
    };
    c.addEventListener("touchstart", stop, { passive: false });
    c.addEventListener("touchmove", stop, { passive: false });
    return () => { c.removeEventListener("touchstart", stop); c.removeEventListener("touchmove", stop); };
  }, []);

  const at = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    const s = r.width / INK_PAGE_W;
    return { x: (e.clientX - r.left) / s, y: (e.clientY - r.top) / s };
  };
  const pressureOf = (e: PointerEvent | React.PointerEvent) =>
    Math.round(((e.pointerType === "pen" ? e.pressure : 0.5) || 0.5) * 100);

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === "touch" && !finger) return; // fingers and palms scroll
    if (e.button > 0 || drawing.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = at(e);
    if (tool === "eraser") {
      drawing.current = { id: e.pointerId, stroke: null, erased: strokesHit(page, x, y) };
      redraw(drawing.current.erased);
      return;
    }
    const hl = tool === "highlighter";
    const stroke: InkStroke = { c: hl ? HIGHLIGHT : color, w: hl ? HIGHLIGHT_W : PEN_W, ...(hl ? { h: true } : {}), p: [Math.round(x), Math.round(y), pressureOf(e)] };
    drawing.current = { id: e.pointerId, stroke, erased: new Set() };
    const ctx = canvas.current?.getContext("2d");
    if (ctx && !hl) drawStroke(ctx, stroke, w / INK_PAGE_W);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    e.preventDefault();
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    if (!d.stroke) {
      let grew = false;
      for (const ev of events) {
        const { x, y } = at(ev);
        for (const i of strokesHit(page, x, y)) if (!d.erased.has(i)) { d.erased.add(i); grew = true; }
      }
      if (grew) redraw(d.erased);
      return;
    }
    const p = d.stroke.p;
    const ctx = canvas.current?.getContext("2d");
    const scale = w / INK_PAGE_W;
    for (const ev of events) {
      const { x, y } = at(ev);
      const lx = p[p.length - 3], ly = p[p.length - 2];
      if ((x - lx) ** 2 + (y - ly) ** 2 < 1.5) continue; // skip near-duplicate points
      p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, pressureOf(ev));
      if (ctx) drawStroke(ctx, { ...d.stroke, p: p.slice(-6) }, scale);
    }
  }

  function up(e: React.PointerEvent<HTMLCanvasElement>) {
    const d = drawing.current;
    if (!d || d.id !== e.pointerId) return;
    drawing.current = null;
    if (d.stroke) onChange({ strokes: [...page.strokes, d.stroke] });
    else if (d.erased.size) onChange({ strokes: page.strokes.filter((_, i) => !d.erased.has(i)) });
  }

  const h = w * (INK_PAGE_H / INK_PAGE_W);
  const line = (h / INK_PAGE_H) * INK_LINE;
  return (
    <div ref={wrap} className="relative w-full overflow-hidden rounded-md bg-[#FCFCFA] shadow-[0_1px_4px_rgba(11,36,54,0.12)]"
      style={{ height: h || undefined, aspectRatio: w ? undefined : `${INK_PAGE_W} / ${INK_PAGE_H}`,
        backgroundImage: "linear-gradient(transparent calc(100% - 1px), #E3E9EF 1px)", backgroundSize: `100% ${line}px` }}>
      <span aria-hidden="true" className="absolute inset-y-0 w-px bg-[#F3CDB9]" style={{ left: `${(INK_MARGIN / INK_PAGE_W) * 100}%` }} />
      <canvas ref={canvas} aria-label={`Page ${index + 1}`} data-testid={`ink-page-${index + 1}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="absolute inset-0 size-full select-none [-webkit-touch-callout:none] [-webkit-user-select:none]"
        style={{ touchAction: finger ? "none" : "pan-y pinch-zoom", cursor: tool === "eraser" ? "cell" : "crosshair" }} />
      <span className="pointer-events-none absolute bottom-2 right-3 text-[11px] text-muted">Page {index + 1}</span>
    </div>
  );
}
