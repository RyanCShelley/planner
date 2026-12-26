"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowUp, Check, ExternalLink, Link2, Mic, Paperclip, Repeat, Search, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { AREA, CORE4, DAYS, FILTER, TASKS, type Att, type DayKey, type Task } from "./data";
import { Art } from "./art";
import { AreaTag, Shell, SkipperMark } from "./parts";
import { dayIn, EXAMPLE, linkAtt, linksIn, sortDump, type Ask, type Sorted } from "./sort";

const longOf = (k: DayKey) => (k === "today" ? "Today" : DAYS.find((d) => d.key === k)!.long);

// One set of tasks for both screens, so what goes to Today in Tasks shows up on Today.
type Store = { tasks: Task[]; note: { text: string; was?: Task[] } | null };
let store: Store = { tasks: TASKS, note: null };
const first = store;
const subs = new Set<() => void>();
const set = (p: Partial<Store>) => { store = { ...store, ...p }; subs.forEach((f) => f()); };
const change = (id: string, patch: Partial<Task> | null, text: string) =>
  set({ note: { text, was: store.tasks }, tasks: patch ? store.tasks.map((t) => (t.id === id ? { ...t, fresh: false, ...patch } : t)) : store.tasks.filter((t) => t.id !== id) });

export function useTasks() {
  const { tasks, note } = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => store, () => first);
  useEffect(() => { if (!note) return; const t = setTimeout(() => set({ note: null }), 6000); return () => clearTimeout(t); }, [note]);
  const toast = note && (
    <div role="status" className="fixed bottom-[88px] left-1/2 z-[60] flex min-h-12 -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-navy py-1.5 pl-5 pr-2 text-sm font-medium text-white xl:bottom-8">
      {note.text}{note.was
        ? <button type="button" onClick={() => set({ tasks: note.was!, note: null })} className="h-9 rounded-full bg-white/15 px-4 font-semibold hover:bg-white/25">Undo</button>
        : <button type="button" aria-label="Dismiss" onClick={() => set({ note: null })} className="grid size-9 place-items-center rounded-full hover:bg-white/15"><X className="size-4" aria-hidden="true" /></button>}</div>
  );
  return { tasks, toast };
}

const fileAtts = (files: Iterable<File>): Att[] => [...files].filter((f) => f.type.startsWith("image/")).map((f, i) => ({ id: `f${Date.now()}${i}`, kind: "image", url: URL.createObjectURL(f), name: f.name || "Screenshot" }));
/** Photos, screenshots (picked or pasted) from one button. */
function AttachButton({ onAdd, className = "" }: { onAdd: (a: Att[]) => void; className?: string }) {
  const pick = useRef<HTMLInputElement>(null);
  return (<>
    <button type="button" aria-label="Add a photo or screenshot" onClick={() => pick.current?.click()} className={`grid shrink-0 place-items-center rounded-full text-navy hover:bg-surface-muted ${className}`}><Paperclip className="size-[21px]" aria-hidden="true" /></button>
    <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files?.length) onAdd(fileAtts(e.target.files)); e.target.value = ""; }} />
  </>);
}
/** A small sign that a task has something with it. */
function Thumb({ atts }: { atts?: Att[] }) {
  if (!atts?.length) return null;
  const img = atts.find((a) => a.kind === "image");
  // eslint-disable-next-line @next/next/no-img-element
  return img ? <img src={img.url} alt="Has a photo" className="size-10 shrink-0 rounded-xl border border-line object-cover object-top" /> : <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"><Link2 className="size-[18px]" aria-label="Has a link" /></span>;
}
function Pieces({ atts, onRemove }: { atts: Att[]; onRemove?: (id: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {atts.map((a) => (
        <li key={a.id} className="relative">
          {a.kind === "image"
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={a.url} alt={a.name} className="h-[92px] w-[74px] rounded-2xl border border-line object-cover object-top" />
            : <span className="flex h-11 max-w-[260px] items-center gap-2 rounded-full bg-primary-soft pl-4 pr-10 text-[15px] font-semibold text-primary"><Link2 className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{a.name}</span></span>}
          {onRemove && <button type="button" aria-label={`Remove ${a.name}`} onClick={() => onRemove(a.id)} className={`absolute grid size-7 place-items-center rounded-full ${a.kind === "image" ? "-right-2 -top-2 bg-navy text-white" : "right-2 top-2 text-primary"}`}><X className="size-4" aria-hidden="true" /></button>}
        </li>
      ))}
    </ul>
  );
}

type Swipe = { label: string; act: () => void };
/** A row that slides: right does one thing, left the other, both with Undo. */
function Slide({ right, left, children, className = "" }: { right: Swipe; left: Swipe; children: React.ReactNode; className?: string }) {
  const [x, setX] = useState(0);
  const [held, setHeld] = useState(false);
  const from = useRef<number | null>(null);
  const moved = useRef(false);
  const go = (to: number, act: () => void) => { setX(to); setTimeout(() => { act(); setX(0); }, 200); };
  return (
    <li className="relative overflow-hidden">
      {x !== 0 && <span aria-hidden="true" className={`absolute inset-0 flex items-center px-5 text-[15px] font-bold ${x > 0 ? "justify-start bg-primary text-white" : "justify-end bg-navy text-white"}`}>{x > 0 ? right.label : left.label}</span>}
      <div
        onPointerDown={(e) => { if (e.button) return; from.current = e.clientX; moved.current = false; }}
        onPointerMove={(e) => { if (from.current === null) return; const dx = e.clientX - from.current; if (!moved.current && Math.abs(dx) < 8) return; if (!moved.current) { moved.current = true; e.currentTarget.setPointerCapture(e.pointerId); } setHeld(true); setX(dx); }}
        onPointerUp={() => { if (from.current === null) return; from.current = null; setHeld(false); if (x > 96) go(500, right.act); else if (x < -96) go(-500, left.act); else setX(0); }}
        onPointerCancel={() => { from.current = null; setHeld(false); setX(0); }}
        onClickCapture={(e) => { if (moved.current) { e.preventDefault(); e.stopPropagation(); moved.current = false; } }}
        style={{ transform: `translateX(${x}px)`, transition: held ? "none" : "transform .2s ease-out", touchAction: "pan-y" }}
        className={`relative flex select-none items-center ${className}`}>{children}</div>
    </li>
  );
}

/** Today is for checking off: one circle per task. */
export function TodayRows({ list, onOpen }: { list: Task[]; onOpen: (id: string) => void }) {
  return (
    <ul className="overflow-hidden rounded-[22px] border border-line bg-white">
      {list.map((t) => (
        <Slide key={t.id} className="min-h-[64px] gap-1 bg-white pl-1.5 pr-4" right={{ label: "Done", act: () => change(t.id, { done: true }, "Done") }} left={{ label: "Not today", act: () => change(t.id, { day: "none" }, "Back in Tasks") }}>
          <button type="button" aria-label={`Done: ${t.title}`} onClick={() => change(t.id, { done: true }, "Done")} className="group/tick grid size-12 shrink-0 place-items-center"><span className="grid size-7 place-items-center rounded-full border-2 border-primary text-transparent group-hover/tick:text-primary group-active/tick:bg-primary group-active/tick:text-white"><Check className="size-4" strokeWidth={3} aria-hidden="true" /></span></button>
          <button type="button" onClick={() => onOpen(t.id)} className="min-w-0 flex-1 py-3 text-left"><span className="block text-[17px] font-semibold leading-snug">{t.title}</span>{t.why && <span className="block truncate text-[15px] text-muted">{t.why}</span>}</button>
          <Thumb atts={t.atts} />
        </Slide>
      ))}
    </ul>
  );
}

/** One task, up close: one button and one box for everything else. */
export function TaskSheet({ t, onClose }: { t: Task; onClose: () => void }) {
  const [words, setWords] = useState("");
  const [big, setBig] = useState<Att | null>(null);
  const today = t.day === "today";
  const attach = (more: Att[]) => set({ tasks: store.tasks.map((x) => (x.id === t.id ? { ...x, atts: [...(x.atts ?? []), ...more] } : x)) });
  useEffect(() => { set({ note: null }); }, []); // the last Undo would sit on top of the button
  function tell() {
    const links = linksIn(words);
    if (links.length) { attach(links.map(linkAtt)); setWords(""); return; }
    const day = dayIn(words);
    if (/\b(delete|remove|drop|never ?mind)\b/i.test(words)) { change(t.id, null, "Deleted"); onClose(); }
    else if (/\bdone\b|finished|did it/i.test(words)) { change(t.id, { done: true }, "Done"); onClose(); }
    else if (day) { change(t.id, { day }, `Moved to ${longOf(day)}`); onClose(); }
    else set({ note: { text: "Mockup: Skipper can't answer that yet" } });
    setWords("");
  }
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-navy/60 xl:place-items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()} className="w-full overflow-hidden rounded-t-[28px] bg-white xl:w-[460px] xl:rounded-[28px]">
        <div className="relative isolate flex min-h-[176px] flex-col bg-navy p-5 text-white">
          <Art area={t.area} seed={t.id.charCodeAt(1)} />
          <div className="flex min-h-11 items-center justify-between"><AreaTag area={t.area} light /><button type="button" aria-label="Close" onClick={onClose} className="-mr-1 grid size-11 place-items-center rounded-full bg-navy/35"><X className="size-5" aria-hidden="true" /></button></div>
          <h2 className="mt-auto max-w-[18ch] pt-4 text-[29px] font-bold leading-[1.1] tracking-[-0.025em] [text-wrap:balance]">{t.title}</h2>
        </div>
        <div className="p-5 pb-7">
          <p className="text-[15px] text-muted">{[longOf(t.day), t.repeats, t.why].filter(Boolean).join(" · ")}</p>
          {!!t.atts?.length && (
            <div className="mt-4 space-y-2">
              {t.atts.some((a) => a.kind === "image") && <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">{t.atts.filter((a) => a.kind === "image").map((a) => <button key={a.id} type="button" aria-label={`Open ${a.name}`} onClick={() => setBig(a)} className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.url} alt="" className="h-[190px] w-[148px] rounded-2xl border border-line object-cover object-top" /></button>)}</div>}
              {t.atts.filter((a) => a.kind === "link").map((a) => <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-primary-soft px-4 text-[16px] font-semibold text-primary"><Link2 className="size-5 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{a.name}</span><ExternalLink className="size-4 shrink-0" aria-hidden="true" /></a>)}
            </div>
          )}
          <button type="button" onClick={() => { change(t.id, today ? { done: true } : { day: "today" }, today ? "Done" : "On Today"); onClose(); }} className={buttonClass("primary", "lg", "mt-4 w-full !rounded-full")}>{today ? "Done" : "Do it today"}</button>
          <form onSubmit={(e) => { e.preventDefault(); if (words.trim()) tell(); }} onPaste={(e) => { const f = fileAtts(e.clipboardData.files); if (f.length) { e.preventDefault(); attach(f); } }} className="mt-3 flex h-12 items-center gap-1 rounded-full bg-bg px-1">
            <AttachButton onAdd={attach} className="size-10" />
            <input value={words} onChange={(e) => setWords(e.target.value)} aria-label="Tell Skipper" placeholder="Move it to Monday, add a link…" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" />
            {words.trim() && <button type="submit" aria-label="Send" className="grid size-10 place-items-center rounded-full bg-primary text-white"><ArrowUp className="size-5" strokeWidth={2.6} aria-hidden="true" /></button>}
          </form>
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {big && <button type="button" aria-label="Close photo" onClick={(e) => { e.stopPropagation(); setBig(null); }} className="fixed inset-0 z-[70] grid place-items-center bg-[#050B14]/95 p-4"><img src={big.url} alt={big.name} className="max-h-full max-w-full rounded-2xl" /></button>}
    </div>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Say everything at once. Skipper splits it, files it, drops repeats and asks when he isn't sure. */
function Dump() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<Att[]>([]);
  const [out, setOut] = useState<(Sorted & { was: Task[]; q: Ask[] }) | null>(null);
  const ready = !!text.trim() || files.length > 0;
  function send() {
    const said = text.trim();
    if (!ready) return;
    const held = files;
    setBusy(true); setText(""); setFiles([]); setOut(null);
    setTimeout(() => {
      const was = store.tasks.map((t) => (t.fresh ? { ...t, fresh: false } : t));
      const r = sortDump(said, was, held);
      set({ tasks: [...was, ...r.added], note: null });
      setOut({ ...r, was, q: r.asks }); setBusy(false);
    }, 1300);
  }
  const answer = (same: boolean) => setOut((o) => {
    if (!o) return o;
    const [a, ...q] = o.q;
    if (!same) set({ tasks: [...store.tasks, a.task] });
    else if (a.task.atts) set({ tasks: store.tasks.map((t) => (t.id === a.like.id ? { ...t, atts: [...(t.atts ?? []), ...a.task.atts!] } : t)) });
    return { ...o, q, added: same ? o.added : [...o.added, a.task], same: same ? [...o.same, { said: a.task.title, like: a.like.title }] : o.same };
  });
  const place = (id: string) => setOut((o) => {
    if (!o) return o;
    const [a, ...loose] = o.loose;
    set({ tasks: store.tasks.map((t) => (t.id === id ? { ...t, atts: [...(t.atts ?? []), a] } : t)) });
    return { ...o, loose };
  });
  return (
    <section aria-label="Dump" className="mb-7">
      <form onPaste={(e) => { const f = fileAtts(e.clipboardData.files); if (f.length) { e.preventDefault(); setFiles([...files, ...f]); } }} onSubmit={(e) => { e.preventDefault(); send(); }} className="rounded-[26px] border border-line-strong bg-white p-2 shadow-[0_4px_18px_rgba(16,35,55,0.07)] focus-within:border-primary">
        <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} aria-label="Dump everything here" placeholder="Dump it all here: words, links, screenshots. Skipper will sort it." rows={text.split("\n").length > 3 ? Math.min(9, text.split("\n").length) : 3}
          className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[18px] leading-relaxed outline-none placeholder:text-muted" />
        {files.length > 0 && <div className="px-3 pb-2 pt-1"><Pieces atts={files} onRemove={(id) => setFiles(files.filter((f) => f.id !== id))} /></div>}
        <div className="flex items-center gap-1">
          <AttachButton onAdd={(a) => setFiles([...files, ...a])} className="size-12" />
          {ready ? <span className="flex-1" /> : <button type="button" onClick={() => { setText(EXAMPLE); setFiles([{ id: "ex", kind: "image", url: FILTER, name: "Air filter 16 x 25 x 1" }]); }} className="mr-auto h-11 text-[14px] font-medium text-muted underline underline-offset-4 hover:text-navy">Try an example</button>}
          {ready ? <button type="submit" className={buttonClass("primary", "lg", "!rounded-full px-7")}>Sort it</button>
            : <button type="button" aria-label="Say it out loud" className="grid size-12 place-items-center rounded-full bg-primary text-white"><Mic className="size-5" aria-hidden="true" /></button>}
        </div>
      </form>
      {busy && <p role="status" className="mt-4 flex items-center gap-2.5 text-[16px] font-semibold text-primary"><SkipperMark size={34} disc={false} className="animate-pulse motion-reduce:animate-none" />Sorting…</p>}
      {out && (
        <div role="status" className="mt-4 flex gap-2.5">
          <SkipperMark size={34} disc={false} />
          <div className="min-w-0 flex-1">
            <p className="flex items-start justify-between gap-3 text-[16px] font-semibold leading-6">
              <span>{out.added.length} new{out.same.length > 0 && `, ${plural(out.same.length, "repeat", "repeats")}`}</span>
              <span className="flex shrink-0 gap-4"><button type="button" onClick={() => { set({ tasks: out.was }); setOut(null); }} className="-my-2.5 h-11 font-semibold text-primary">Undo</button>{!out.q.length && !out.loose.length && <button type="button" onClick={() => setOut(null)} className="-my-2.5 h-11 font-semibold text-primary">OK</button>}</span></p>
            {out.same.length > 0 && <ul className="mt-1 text-[15px] leading-relaxed text-muted">{out.same.map((s, i) => <li key={i}>{s.twice ? `You said “${s.said}” twice` : `“${s.said}” is already “${s.like}”`}</li>)}</ul>}
            {out.q[0] && (
              <div className="mt-3 rounded-[22px] bg-primary-soft p-4">
                <p className="text-[16px] leading-snug">Is <b>{out.q[0].task.title}</b> the same as <b>{out.q[0].like.title}</b>?</p>
                <div className="mt-3 grid grid-cols-2 gap-2"><button type="button" onClick={() => answer(true)} className="h-11 rounded-full bg-white text-[15px] font-bold text-navy hover:bg-surface-muted">Same thing</button><button type="button" onClick={() => answer(false)} className="h-11 rounded-full bg-white text-[15px] font-bold text-navy hover:bg-surface-muted">Keep both</button></div>
              </div>
            )}
            {!out.q.length && out.loose[0] && (
              <div className="mt-3 rounded-[22px] bg-primary-soft p-4">
                <div className="flex gap-3"><Pieces atts={[out.loose[0]]} /><p className="text-[16px] font-semibold leading-snug">Which task is this for?</p></div>
                <div className="mt-3 flex flex-wrap gap-2">{out.added.slice(0, 6).map((t) => <button key={t.id} type="button" onClick={() => place(t.id)} className="min-h-11 rounded-full bg-white px-4 text-[15px] font-bold text-navy hover:bg-surface-muted">{t.title}</button>)}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function Tasks() {
  const { tasks, toast } = useTasks();
  const [find, setFind] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const hit = (t: Task) => !find || `${t.title} ${AREA[t.area].name}`.toLowerCase().includes(find.toLowerCase());
  const live = tasks.filter((t) => !t.done && t.day !== "today" && hit(t));
  const past = find === null ? [] : tasks.filter((t) => t.done && hit(t));
  const rank = (t: Task) => (t.fresh ? -1 : DAYS.findIndex((d) => d.key === t.day));
  const open = tasks.find((t) => t.id === sel && !t.done);
  return (
    <Shell at="tasks" title="Tasks" bar={false} action={<button type="button" aria-label={find === null ? "Search tasks" : "Close search"} onClick={() => setFind(find === null ? "" : null)} className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-surface-muted xl:mr-0">{find === null ? <Search className="size-[21px]" aria-hidden="true" /> : <X className="size-[21px]" aria-hidden="true" />}</button>}>
      <div className="max-w-[1180px] pb-10">
        {find === null ? <Dump />
          : <label className="mb-5 flex h-12 items-center gap-2 rounded-full border border-line-strong bg-white px-4"><Search className="size-[18px] text-muted" aria-hidden="true" /><input autoFocus value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search tasks" placeholder="Search, including done" className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" /></label>}
        <div className="gap-4 xl:columns-2">
          {[...CORE4, "general" as const].map((k) => {
            const list = live.filter((t) => t.area === k).sort((a, b) => rank(a) - rank(b));
            if (!list.length) return null;
            return (
              <section key={k} aria-label={AREA[k].name} className="mb-4 break-inside-avoid overflow-hidden rounded-[24px] border border-line bg-white">
                <h2 className="relative isolate flex h-[60px] items-center justify-between bg-navy px-4 text-white"><Art area={k} /><AreaTag area={k} light /><span className="grid size-7 place-items-center rounded-full bg-navy/45 text-[13px] font-bold">{list.length}</span></h2>
                <ul className="py-1">
                  {list.map((t) => (
                    <Slide key={t.id} className="bg-white" right={{ label: "Today", act: () => change(t.id, { day: "today" }, "On Today") }} left={{ label: "Delete", act: () => change(t.id, null, "Deleted") }}>
                      <button type="button" onClick={() => setSel(t.id)} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-muted">
                        <span className="min-w-0 flex-1 text-[17px] font-medium leading-snug">{t.title}</span>
                        {t.repeats && <Repeat className="size-4 shrink-0 text-muted" aria-label={t.repeats} />}
                        <Thumb atts={t.atts} />
                        {t.fresh && <span className="shrink-0 rounded-full bg-sunlight px-2 py-0.5 text-[12px] font-bold text-navy">New</span>}
                        {t.day !== "none" && <span className="shrink-0 text-[15px] text-muted">{t.day === "later" ? "Later" : DAYS.find((d) => d.key === t.day)!.top}</span>}
                      </button>
                    </Slide>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
        {past.length > 0 && <section aria-label="Completed" className="mt-3"><h2 className="mb-1 text-[15px] font-medium text-muted">Completed</h2><ul>{past.map((t) => <li key={t.id} className="flex items-center gap-3 text-[17px] text-muted"><Check className="size-5 text-primary" strokeWidth={2.6} aria-hidden="true" /><span className="min-w-0 flex-1 line-through">{t.title}</span><button type="button" onClick={() => change(t.id, { done: false }, "Put back")} className="h-11 px-2 text-[15px] font-semibold text-primary">Put back</button></li>)}</ul></section>}
        {!live.length && !past.length && <p className="py-16 text-center text-lg font-semibold">{find ? "Nothing found" : "All clear"}</p>}
      </div>
      {open && <TaskSheet t={open} onClose={() => setSel(null)} />}
      {toast}
    </Shell>
  );
}
