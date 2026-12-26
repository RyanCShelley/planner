"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUp, Check, Hash, Plus } from "lucide-react";
import { AreaIcon } from "@/lib/icons";
import { buttonClass } from "@/components/ui/button";
import { Art } from "./art";
import { CardStrip } from "./cards";
import { HowMany } from "./decks";
import { MorningGate, setMorning, useMorningDone } from "./morning";
import { AREA, type AreaKey } from "./data";
import { ActionCheck, AreaTag, Shell, SkipperBar, SkipperMark, Switch } from "./parts";
import { TaskSheet, TodayRows, useTasks } from "./tasks";
import { useProjects } from "./projects";
import { FRIDAY, moveStep, patchStep, toggleDay, useRitual } from "./ritual";

// --- Today: his cards, what is left today, and this week's goals. Shut until the morning ritual is done ---
export function Today() {
  const done = useMorningDone();
  const { days, steps } = useRitual();
  const runs = days[FRIDAY] && steps.some((s) => s.on);
  if (done === null) return <div className="min-h-dvh bg-navy" />;
  return done || !runs ? <OpenDay /> : <MorningGate />;
}
function OpenDay() {
  const { tasks, toast } = useTasks();
  const [sel, setSel] = useState<string | null>(null);
  const { projects, toggle } = useProjects();
  const left = projects.flatMap((p) => p.actions).filter((a) => !a.done).length;
  const mine = tasks.filter((t) => t.day === "today" && !t.done);
  const open = tasks.find((t) => t.id === sel);
  return (
    <Shell at="today" title="Today" sub="Friday, December 25" action={<button type="button" onClick={() => setMorning(false)} className="h-11 px-2 text-sm font-semibold text-primary">Show morning</button>}>
      <div className="grid max-w-[1180px] gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="min-w-0 xl:col-span-2"><CardStrip /></div>
        <section aria-label="Today's tasks" className="min-w-0 xl:order-1">
          <h2 className="mb-1 flex items-baseline justify-between text-lg font-bold tracking-[-0.01em]">Today's tasks<span className="text-sm font-medium text-muted">{mine.length} left</span></h2>
          {mine.length ? <TodayRows list={mine} onOpen={setSel} /> : <p className="py-10 text-center text-lg font-semibold">Today is clear</p>}
        </section>
        <section aria-label="This week's goals" className="min-w-0 xl:order-2">
          <h2 className="mb-2.5 flex items-baseline justify-between text-lg font-bold tracking-[-0.01em]">This week's goals<span className="text-sm font-medium text-muted">{left} left</span></h2>
          <div className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 [scrollbar-width:none] xl:mx-0 xl:block xl:space-y-3 xl:px-0">
            {projects.filter((p) => p.actions.some((a) => !a.done)).slice(0, 4).map((p) => { const a = p.actions.find((x) => !x.done)!; return (
              <article key={p.id} className="w-[286px] shrink-0 snap-start overflow-hidden rounded-[22px] border border-line bg-white xl:w-auto">
                <Link href="/brand/next/project" className="relative isolate block bg-navy px-4 pb-3 pt-3.5 text-white"><Art area={p.area} pic={p.pic} from="left" /><AreaTag area={p.area} light /><span className="mt-3 block truncate text-[15px] font-bold">{p.goal}</span></Link>
                <div className="p-2"><ActionCheck text={a.text} done={false} onToggle={() => toggle(p.id, a.id)} /></div>
              </article>); })}
          </div>
        </section>
      </div>
      {open && !open.done && <TaskSheet t={open} onClose={() => setSel(null)} />}
      {toast}
    </Shell>
  );
}

// --- Skipper: one thread, one voice, one box ---
type Msg = { me?: boolean; text: string };
export function Skipper() {
  const [msgs, setMsgs] = useState<Msg[]>([{ me: true, text: "Move the dentist to Monday and remind me to bring the insurance card" }]);
  const [ok, setOk] = useState<"" | "yes" | "no">("");
  const [topics, setTopics] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const send = (text: string) => { setMsgs((m) => [...m, { me: true, text }, { text: "This is a mockup, so I can't answer yet. In the app, your reply shows up here." }]); setTimeout(() => end.current?.scrollIntoView({ block: "end" }), 30); };
  return (
    <Shell at="skipper" title="Skipper" bar={false}
      action={<button type="button" onClick={() => setTopics(!topics)} aria-expanded={topics} aria-label="Topics" className="grid size-11 place-items-center rounded-full border border-line bg-white xl:hidden"><Hash className="size-5" aria-hidden="true" /></button>}>
      {topics && <div className="mb-4 flex flex-wrap gap-2 xl:hidden">{["family", "church", "leadership"].map((t) => <button key={t} type="button" className="h-11 rounded-full border border-line bg-white px-4 text-sm font-semibold">#{t}</button>)}<button type="button" aria-label="New topic" className="grid size-11 place-items-center rounded-full border border-line bg-white text-primary"><Plus className="size-5" aria-hidden="true" /></button></div>}
      <div className="mx-auto max-w-[680px] pb-32">
        <p className="mb-2 flex items-center gap-2 text-[13px] font-medium text-muted"><SkipperMark size={34} disc={false} />7:00 AM</p>
        <article className="rounded-[26px] bg-white p-5 text-base leading-relaxed xl:p-7">
          <h2 className="text-[22px] font-bold leading-tight tracking-[-0.02em]">Good morning, Ryan</h2>
          <p className="mt-2">It's Christmas. Two small things today, then put the phone in the drawer.</p>
          <ul className="mt-4 space-y-3.5">
            {([["Call the plumber about the shower", "They may be closed until Monday, so I'd move it.", "general"], ["Read Acts 9–12", "You're at chapter 9. Two chapters today keeps you on pace.", "faith"]] as [string, string, AreaKey][]).map(([t, why, k]) => (
              <li key={t} className="flex gap-3"><span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-bg" style={{ color: AREA[k].ink }}><AreaIcon icon={AREA[k].icon} className="size-5" /></span>
                <span><Link href="/brand/next/tasks" className="font-bold text-primary underline decoration-primary/40 underline-offset-4">{t}</Link><span className="block text-[15px] leading-snug text-muted">{why}</span></span></li>))}
          </ul>
        </article>
        <div className="mt-4 space-y-4">
          {msgs.slice(0, 1).map((m) => <p key={m.text} className="ml-auto w-fit max-w-[84%] rounded-[22px] bg-primary px-4 py-3 text-base leading-snug text-white">{m.text}</p>)}
          <div className="max-w-[92%]">
            <p className="text-base leading-relaxed">Here's what I'll change:</p>
            <div className="mt-2 rounded-[22px] border border-line bg-white p-4">
              <p className="flex flex-wrap items-center gap-2 font-bold">Book the dentist<span className="flex items-center gap-2 text-sm font-semibold text-muted">Tuesday<ArrowRight className="size-4 text-primary" aria-hidden="true" /><span className="text-navy">Monday</span></span></p>
              <p className="mt-1 text-sm text-muted">Note: bring the insurance card</p>
              {ok ? <p role="status" className="mt-3 flex items-center gap-2 text-sm font-bold text-primary">{ok === "yes" ? <><Check className="size-4" strokeWidth={3} aria-hidden="true" />Done</> : "Left as it was"}<button type="button" onClick={() => setOk("")} className="ml-auto font-semibold underline underline-offset-4">Undo</button></p>
                : <div className="mt-3 flex gap-2"><button type="button" onClick={() => setOk("yes")} className={buttonClass("primary", "lg", "!rounded-full flex-1")}>Do it</button><button type="button" onClick={() => setOk("no")} className={buttonClass("secondary", "lg", "!rounded-full flex-1")}>Leave it</button></div>}
            </div>
          </div>
          {msgs.slice(1).map((m, i) => m.me ? <p key={i} className="ml-auto w-fit max-w-[84%] rounded-[22px] bg-primary px-4 py-3 leading-snug text-white">{m.text}</p> : <p key={i} className="max-w-[92%] leading-relaxed">{m.text}</p>)}
          <div ref={end} />
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-bg via-bg/95 to-transparent px-3 pb-3 pt-6 xl:left-[217px] xl:pb-7"><div className="mx-auto max-w-[680px]"><SkipperBar onSend={send} /></div></div>
    </Shell>
  );
}


// --- Settings: just the part he asked about, which calendars show ---
export function SettingsScreen() {
  const { days, steps } = useRitual();
  const [on, setOn] = useState<Record<string, boolean>>({ Personal: true, Family: true, Work: true, Church: true, "Jr choir": false, "Holidays in United States": true });
  return (
    <Shell at="settings" title="Settings">
      <div className="max-w-[620px]">
        <h2 className="mb-2.5 text-lg font-bold tracking-[-0.01em]">Morning ritual</h2>
        <div className="mb-9 overflow-hidden rounded-[22px] border border-line bg-white">
          <div role="group" aria-label="Days" className="flex justify-between border-b border-line px-4 py-3.5">
            {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d, i) => <button key={d} type="button" aria-label={d} aria-pressed={days[i]} onClick={() => toggleDay(i)} className={`grid size-11 place-items-center rounded-full text-[15px] font-bold ${days[i] ? "bg-navy text-white" : "bg-bg text-navy"}`}>{d[0]}</button>)}
          </div>
          <ol>
            {steps.map((s, i) => (
              <li key={s.id} className="border-b border-line pl-2 pr-5 last:border-0"><div className="flex items-center">
                <button type="button" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => moveStep(s.id, -1)} className="grid h-12 w-9 place-items-center text-primary disabled:opacity-25"><ArrowUp className="size-[18px]" aria-hidden="true" /></button>
                <button type="button" aria-label={`Move ${s.name} down`} disabled={i === steps.length - 1} onClick={() => moveStep(s.id, 1)} className="mr-2 grid h-12 w-9 place-items-center text-primary disabled:opacity-25"><ArrowDown className="size-[18px]" aria-hidden="true" /></button>
                <Switch label={s.name} on={s.on} onChange={(on) => patchStep(s.id, { on })} /></div>
                {s.kind === "deck" && s.on && <div className="-mt-2 pb-2 pl-20"><HowMany deck={s} /></div>}
              </li>
            ))}
          </ol>
        </div>
        <h2 className="mb-2.5 text-lg font-bold tracking-[-0.01em]">Show these calendars</h2>
        <ul className="overflow-hidden rounded-[22px] border border-line bg-white">
          {Object.entries(on).map(([name, shown]) => (
            <li key={name} className="border-b border-line last:border-0"><label className="flex min-h-[60px] cursor-pointer items-center justify-between px-5 text-[17px] font-medium">{name}
              <input type="checkbox" role="switch" checked={shown} onChange={() => setOn({ ...on, [name]: !shown })} className="peer sr-only" />
              <span aria-hidden="true" className="relative h-8 w-[52px] rounded-full bg-line-strong transition-colors after:absolute after:left-1 after:top-1 after:size-6 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2" /></label></li>
          ))}
        </ul>
        <p className="mt-3 text-[15px] text-muted">Google Calendar doesn't change.</p>
      </div>
    </Shell>
  );
}
