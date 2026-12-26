"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Flame, Mic, Pencil, Plus, X } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { AreaIcon } from "@/lib/icons";
import { AREA, CORE4, PROJECTS, type Action, type Project } from "./data";
import { Art, type Pic } from "./art";
import { BackgroundPicker } from "./background";
import { ActionCheck, AreaTag, Course, Shell } from "./parts";

export function useProjects() {
  const [projects, set] = useState(PROJECTS);
  const patch = (id: string, f: (a: Action[]) => Action[]) => set((ps) => ps.map((p) => (p.id === id ? { ...p, actions: f(p.actions) } : p)));
  return { projects, toggle: (pid: string, aid: string) => patch(pid, (as) => as.map((a) => (a.id === aid ? { ...a, done: !a.done } : a))), add: (pid: string, text: string) => patch(pid, (as) => [...as, { id: `${Date.now()}`, text, done: false }]) };
}
const DAILY = /\b(daily|every (day|morning|evening|night)|each (day|morning|evening|night))\b/i;

function AddAction({ onAdd, preset = "" }: { onAdd: (t: string) => void; preset?: string }) {
  const [t, setT] = useState(preset);
  const [made, setMade] = useState(false);
  const daily = DAILY.test(t);
  if (made) return <p role="status" className="flex items-center gap-2 rounded-2xl bg-primary-soft px-4 py-3 text-[15px] font-semibold text-primary"><Flame className="size-5" aria-hidden="true" />Added to Disciplines. Check it off on Today.</p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) { onAdd(t.trim()); setT(""); } }}>
      <div className="flex h-12 items-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-white pl-3.5 pr-1.5 focus-within:border-solid focus-within:border-primary">
        <Plus className="size-5 shrink-0 text-primary" aria-hidden="true" />
        <input value={t} onChange={(e) => setT(e.target.value)} aria-label="Add an action for this week" placeholder="Add an action" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted" />
        {t.trim() && !daily && <button className={buttonClass("primary", "sm", "!rounded-xl")}>Add</button>}
      </div>
      {daily && (
        <div className="mt-2 rounded-2xl bg-navy p-4 text-white">
          <p className="flex items-center gap-2 font-bold"><Flame className="size-5 text-sunlight" aria-hidden="true" />That sounds like a discipline</p>
          <p className="mt-1 text-sm leading-relaxed text-white/85">You do it again and again, so it won't ever be finished this week.</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => setMade(true)} className="h-11 rounded-full bg-white px-4 text-sm font-bold text-navy">Make it a discipline</button>
            <button type="submit" className="h-11 rounded-full border border-white/40 px-4 text-sm font-semibold">Keep it here</button></div>
        </div>
      )}
    </form>
  );
}

function ProjectCard({ p, toggle }: { p: Project; toggle: (a: string) => void }) {
  return (
    <article className="overflow-hidden rounded-[26px] border border-line bg-white">
      <Link href="/brand/next/project" className="relative isolate flex min-h-[204px] flex-col bg-navy p-5 text-white">
        <Art area={p.area} pic={p.pic} from="left" />
        <AreaTag area={p.area} light />
        <span className="mt-auto pt-8 text-[15px] font-medium text-white/90">{p.name}</span>
        <span className="mt-0.5 max-w-[17ch] text-[27px] font-bold leading-[1.1] tracking-[-0.02em] [text-wrap:balance]">{p.goal}</span>
        <span className="mt-4 flex items-center gap-3 text-[13px] font-medium"><Course week={p.week} weeks={p.weeks} light /><span className="shrink-0">{p.by}</span></span>
      </Link>
      <div className="space-y-2 p-3">
        {p.actions.map((x) => <ActionCheck key={x.id} text={x.text} done={x.done} onToggle={() => toggle(x.id)} />)}
      </div>
    </article>
  );
}

export function Projects() {
  const { projects, toggle } = useProjects();
  const all = projects.flatMap((p) => p.actions);
  const done = all.filter((a) => a.done).length;
  return (
    <Shell at="projects" title="Projects" sub={`${done} of ${all.length} done this week`}
      action={<Link href="/brand/next/check" className={buttonClass("primary", "md", "!rounded-full")}>Weekly check</Link>}>
      <div className="max-w-[1180px]">
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {CORE4.map((k) => projects.filter((p) => p.area === k).map((p) => <ProjectCard key={p.id} p={p} toggle={(id) => toggle(p.id, id)} />))}
        </div>
        <button type="button" className="mt-5 flex min-h-[92px] w-full items-center justify-center gap-4 rounded-[26px] border-2 border-dashed border-line-strong px-4 text-[15px] font-semibold text-primary hover:border-primary">
          <Plus className="size-5" aria-hidden="true" />New project
          <span className="flex gap-1.5">{CORE4.map((k) => <span key={k} title={AREA[k].name} className="grid size-8 place-items-center rounded-full bg-primary-soft"><AreaIcon icon={AREA[k].icon} className="size-4" /></span>)}</span></button>
      </div>
    </Shell>
  );
}

export function ProjectPage({ preset }: { preset?: string }) {
  const { projects, toggle, add } = useProjects();
  const p = projects[0];
  const a = AREA[p.area];
  const [own, setOwn] = useState<Pic | null>(null);
  const [editing, setEditing] = useState(false);
  return (
    <Shell at="projects" title={p.name} sub={a.name} action={<button type="button" aria-label="Change the background" onClick={() => setEditing(true)} className="grid size-11 place-items-center rounded-full text-navy hover:bg-surface-muted"><Pencil className="size-5" aria-hidden="true" /></button>}>
      <div className="max-w-[1180px]">
        <section className="relative isolate overflow-hidden rounded-[26px] bg-navy p-5 text-white xl:p-8">
          <Art area={p.area} pic={p.pic} own={own} from="left" />
          <AreaTag area={p.area} light />
          <h2 className="mt-16 max-w-[17ch] text-[34px] font-bold leading-[1.05] tracking-[-0.03em] [text-wrap:balance] xl:mt-20 xl:text-[52px]">{p.goal}</h2>
          <p className="mt-3 max-w-[42ch] text-base leading-relaxed text-white/90">{p.why}</p>
          <div className="mt-6 max-w-[560px]"><Course week={p.week} weeks={p.weeks} light /><p className="mt-2 flex justify-between text-[13px] font-medium"><span>Week {p.week} of {p.weeks}</span><span>{p.by}</span></p></div>
        </section>
        <div className="mt-6 grid items-start gap-7 xl:grid-cols-[1fr_1fr]">
          <section aria-label="This week">
            <h3 className="mb-3 text-xl font-bold tracking-[-0.01em]">This week</h3>
            <div className="space-y-2">{p.actions.map((x) => <ActionCheck key={x.id} text={x.text} done={x.done} onToggle={() => toggle(p.id, x.id)} />)}
              <AddAction onAdd={(t) => add(p.id, t)} preset={preset} /></div>
          </section>
          <section aria-label="Past weeks">
            <h3 className="mb-3 text-xl font-bold tracking-[-0.01em]">Past weeks</h3>
            <ol className="space-y-3">
              {p.past.map((w) => (
                <li key={w.label} className="rounded-[22px] border border-line bg-white p-4">
                  <p className="text-[13px] font-semibold text-muted">{w.label}</p>
                  <p className="mt-1 text-[19px] font-bold leading-snug tracking-[-0.01em]">{w.learned}</p>
                  <ul className="mt-3 flex flex-wrap gap-1.5 text-[13px] font-semibold">
                    {w.done.map((d) => <li key={d} className="flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1.5 text-primary"><Check className="size-3.5" strokeWidth={3} aria-hidden="true" />{d}</li>)}
                    {w.missed.map((d) => <li key={d} className="rounded-full border border-line px-3 py-1.5 text-muted">{d}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-navy/70 xl:place-items-center" onClick={() => setEditing(false)}>
          <div role="dialog" aria-modal="true" aria-label="Background" onClick={(e) => e.stopPropagation()} className="w-full rounded-t-[28px] bg-white p-5 pb-7 xl:w-[560px] xl:rounded-[28px]">
            <div className="mb-3 flex items-center justify-between"><h2 className="text-xl font-bold tracking-[-0.01em]">Background</h2><button type="button" aria-label="Close" onClick={() => setEditing(false)} className="-mr-2 grid size-11 place-items-center rounded-full text-muted hover:bg-surface-muted"><X className="size-5" aria-hidden="true" /></button></div>
            <BackgroundPicker area={p.area} words={p.goal} own={own} onPick={setOwn} />
            <button type="button" onClick={() => setEditing(false)} className={buttonClass("primary", "lg", "mt-5 w-full !rounded-full")}>Done</button>
          </div>
        </div>
      )}
    </Shell>
  );
}

/** The weekly check: one project at a time, one question at a time. */
export function WeeklyCheck({ at = 0 }: { at?: number }) {
  const { projects, toggle } = useProjects();
  const p = projects[0];
  const [step, setStep] = useState(at);
  const [learned, setLearned] = useState(at > 1 ? "Ananias was scared and went anyway." : "");
  const [again, setAgain] = useState<Record<string, boolean>>({});
  const [next, setNext] = useState<string[]>(at > 1 ? ["Read Acts 13–16"] : []);
  const [t, setT] = useState("");
  const left = p.actions.filter((x) => !x.done);
  const chosen = next.length + left.filter((x) => again[x.id]).length;
  const Q = ["What got done?", "What did you learn?", "What's next?", "Your week is set"];
  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-navy text-white">
      <Art area={p.area} pic={p.pic} />
      <span aria-hidden="true" className="absolute inset-0 -z-10 bg-navy/45" />
      <div className="mx-auto flex w-full max-w-[620px] flex-1 flex-col px-5 pb-6 pt-4">
        <div className="flex gap-1.5" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-white" : "bg-white/30"}`} />)}</div>
        <div className="mt-3 flex items-center justify-between"><AreaTag area={p.area} light /><Link href="/brand/next/projects" aria-label="Close weekly check" className="grid size-11 place-items-center rounded-full bg-white/15"><X className="size-5" aria-hidden="true" /></Link></div>
        <p className="mt-6 text-[15px] font-medium text-white/90 xl:mt-14">{p.goal}</p>
        <h1 className="mt-1 text-[38px] font-bold leading-[1.05] tracking-[-0.03em] xl:text-[52px]">{Q[step]}</h1>
        <div className="mt-6 flex-1 space-y-2">
          {step === 0 && p.actions.map((x) => <ActionCheck key={x.id} light text={x.text} done={x.done} onToggle={() => toggle(p.id, x.id)} />)}
          {step === 1 && (
            <div className="relative"><textarea value={learned} onChange={(e) => setLearned(e.target.value)} aria-label="What did you learn?" placeholder="Write or talk it out" rows={7} className="w-full resize-none rounded-[22px] bg-white p-5 pb-16 text-xl leading-relaxed text-navy outline-none placeholder:text-muted" />
              <button type="button" aria-label="Talk" className="absolute bottom-5 right-4 grid size-12 place-items-center rounded-full bg-primary"><Mic className="size-5" aria-hidden="true" /></button></div>
          )}
          {step === 2 && (<>
            {next.map((x) => <p key={x} className="flex min-h-12 items-center justify-between rounded-2xl bg-white pl-4 pr-1 text-[15px] font-semibold text-navy">{x}<button type="button" aria-label={`Remove ${x}`} onClick={() => setNext(next.filter((n) => n !== x))} className="grid size-11 place-items-center text-muted"><X className="size-4" /></button></p>)}
            <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) { setNext([...next, t.trim()]); setT(""); } }} className="flex h-12 items-center gap-2 rounded-2xl border-2 border-dashed border-white/50 px-3.5"><Plus className="size-5" aria-hidden="true" /><input value={t} onChange={(e) => setT(e.target.value)} aria-label="Next action" placeholder="Add what's next" className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-white/80" /></form>
            {left.length > 0 && <div className="pt-5"><p className="mb-2 text-[15px] font-semibold">Didn't finish. Choose it again, or let it go.</p>
              {left.map((x) => <div key={x.id} className="mb-2 rounded-2xl bg-white/15 p-3"><p className="px-1 text-[15px] font-semibold">{x.text}</p><div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" aria-pressed={again[x.id] === true} onClick={() => setAgain({ ...again, [x.id]: true })} className={`h-11 rounded-xl text-sm font-bold ${again[x.id] === true ? "bg-white text-primary" : "border border-white/40"}`}>Choose again</button>
                <button type="button" aria-pressed={again[x.id] === false} onClick={() => setAgain({ ...again, [x.id]: false })} className={`h-11 rounded-xl text-sm font-bold ${again[x.id] === false ? "bg-white text-primary" : "border border-white/40"}`}>Let it go</button></div></div>)}</div>}
          </>)}
          {step === 3 && [...next, ...left.filter((x) => again[x.id]).map((x) => x.text)].map((x) => <p key={x} className="flex min-h-12 items-center gap-3 rounded-2xl bg-white px-4 text-[15px] font-semibold text-navy"><ArrowRight className="size-4 text-primary" aria-hidden="true" />{x}</p>)}
        </div>
        <div className="mt-5 flex gap-2">
          {step > 0 && step < 3 && <button type="button" aria-label="Back" onClick={() => setStep(step - 1)} className="grid size-[52px] shrink-0 place-items-center rounded-full border border-white/40"><ArrowLeft className="size-5" aria-hidden="true" /></button>}
          {step < 3 ? <button type="button" disabled={step === 2 && !chosen} onClick={() => setStep(step + 1)} className="h-[52px] flex-1 rounded-full bg-white text-base font-bold text-navy disabled:opacity-50">{step === 2 ? "Set my week" : "Next"}</button>
            : <Link href="/brand/next/projects" className="grid h-[52px] flex-1 place-items-center rounded-full bg-white text-base font-bold text-navy">Next project: {projects[1].name}</Link>}
        </div>
      </div>
    </div>
  );
}
