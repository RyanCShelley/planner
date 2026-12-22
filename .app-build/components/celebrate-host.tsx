"use client";

/**
 * Celebrations (Phase 4a). Mounted once in the app layout. It notices wins as they happen and
 * celebrates each in proportion:
 *   Today's top 3 done      -> a 2-second full-screen moment with the Helm mark (no pick)
 *   discipline streak 7/30/100 -> a card, pick an S celebration
 *   milestone done          -> a card with the project's why, pick an M celebration
 *   project / goal done     -> a recap, pick an L celebration, optionally share
 * Wins are logged once (unique per kind + ref), so a reload or a second device never asks twice.
 * Only wins from the last two days are noticed, so turning this on doesn't replay old ones.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Share2, X } from "lucide-react";
import { db, useDayPicks, useTableRows } from "@/lib/data";
import { today } from "@/lib/dates";
import { notify } from "@/lib/task-moves";
import { EMPTY, ruleOf, useDisciplineChecks, useDisciplines } from "@/lib/disciplines";
import { streak } from "@/lib/streaks";
import { daysBetween, needAges, needInfo, nudgeLine, rankMenu, sizeFor, streakKey, streakMark, type Need } from "@/lib/celebrate";
import { OPEN_CELEBRATION, pickCelebration, recordWin, useCelebrations, useWins, type Celebration, type Win } from "@/lib/celebrations";
import { HelmMark } from "./brand/helm-logo";
import { Button } from "./ui/button";

const RECENT_MS = 2 * 86_400_000;

type Detail = {
  eyebrow: string;
  heading: string;
  line?: string;
  why?: string | null;
  stats?: { value: string; label: string }[];
  dates?: string;
};

export function CelebrateHost() {
  // In the automated browser tests, celebrations stay out of other tests' way unless a test asks for them.
  const [on, setOn] = useState(false);
  useEffect(() => setOn(process.env.NEXT_PUBLIC_E2E !== "1" || localStorage.getItem("helm:e2e-celebrate") === "1"), []);
  return on ? <Celebrations /> : null;
}

function Celebrations() {
  const [queue, setQueue] = useState<Win[]>([]);
  const show = useCallback((w: Win) => setQueue((q) => (q.some((x) => x.id === w.id) ? q : [...q, w])), []);
  const close = useCallback(() => setQueue((q) => q.slice(1)), []);

  useWinWatcher(show);

  useEffect(() => {
    const open = (e: Event) => show((e as CustomEvent<Win>).detail);
    window.addEventListener(OPEN_CELEBRATION, open);
    return () => window.removeEventListener(OPEN_CELEBRATION, open);
  }, [show]);

  const current = queue[0];
  if (!current) return null;
  if (current.kind === "three") return <ThreeForThree key={current.id} title={current.title} onDone={close} />;
  return <PickCelebration key={current.id} win={current} onClose={close} />;
}

/* ---------- noticing wins ---------- */

function useWinWatcher(show: (w: Win) => void) {
  const day = today();
  const since = useMemo(() => new Date(Date.now() - RECENT_MS).toISOString(), []);
  const tried = useRef(new Set<string>());

  const log = useCallback(async (w: { kind: Win["kind"]; ref_key: string; title: string; mark?: number | null }) => {
    const key = `${w.kind}:${w.ref_key}`;
    if (tried.current.has(key)) return;
    tried.current.add(key);
    const row = await recordWin(w);
    if (row) show(row);
  }, [show]);

  // Today's top 3: everything picked for the day is done, whether that was one, two or three (no 3-of-3 rule).
  const picks = useDayPicks(day);
  useEffect(() => {
    if (picks.length > 0 && picks.every((p) => p.done_at)) {
      void log({ kind: "three", ref_key: day, title: picks.length === 3 ? "Three for three" : `${picks.length} for ${picks.length}` });
    }
  }, [picks, day, log]);

  // Milestones checked off recently.
  const { rows: milestones } = useTableRows<{ id: string; title: string; done_at: string }>("milestones",
    () => db().from("milestones").select("id,title,done_at").gte("done_at", since), [since]);
  useEffect(() => {
    for (const m of milestones ?? []) void log({ kind: "milestone", ref_key: m.id, title: m.title });
  }, [milestones, log]);

  // Projects finished recently, and standalone goals (a project's goal is celebrated as the project).
  const { rows: projects } = useTableRows<{ id: string; title: string }>("projects",
    () => db().from("projects").select("id,title").eq("status", "done").gte("updated_at", since), [since]);
  useEffect(() => {
    for (const p of projects ?? []) void log({ kind: "project", ref_key: p.id, title: p.title });
  }, [projects, log]);
  const { rows: goals } = useTableRows<{ id: string; goal: string }>("goals",
    () => db().from("goals").select("id,goal").eq("status", "done").is("project_id", null).gte("updated_at", since), [since]);
  useEffect(() => {
    for (const g of goals ?? []) void log({ kind: "goal", ref_key: g.id, title: g.goal });
  }, [goals, log]);

  // Discipline streaks landing on 7, 30 or 100 with a check-in today or yesterday.
  const { disciplines } = useDisciplines();
  const checks = useDisciplineChecks();
  useEffect(() => {
    const yesterday = new Date(Date.now() - 86_400_000);
    const recent = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
    for (const d of disciplines) {
      const c = checks.get(d.id) ?? EMPTY;
      const lastDone = [...c.entries()].filter(([, s]) => s === "done").map(([k]) => k).sort().at(-1);
      if (!lastDone || lastDone < recent) continue;
      const s = streak(ruleOf(d), c, day);
      const mark = streakMark(s.current);
      if (!mark) continue;
      const unit = s.unit === "week" ? "weeks" : "days";
      void log({ kind: "streak", ref_key: streakKey(d.id, mark, lastDone), title: `${mark} ${unit}: ${d.name}`, mark });
    }
  }, [disciplines, checks, day, log]);
}

/* ---------- Today's top 3: the short moment ---------- */

const CONFETTI = ["#F2C744", "#2474C6", "#009E91", "#D2477A", "#8063BC", "#D9711C", "#FFFFFF"];

function Confetti({ count = 70 }: { count?: number }) {
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: `${(i * 37) % 100}%`, delay: `${((i * 53) % 60) / 100}s`, rot: (i * 47) % 360, color: CONFETTI[i % CONFETTI.length],
  })), [count]);
  return (
    <div aria-hidden="true" className="helm-confetti pointer-events-none absolute inset-0 overflow-hidden">
      {bits.map((b, i) => <i key={i} style={{ left: b.left, animationDelay: b.delay, background: b.color, rotate: `${b.rot}deg` }} />)}
    </div>
  );
}

function ThreeForThree({ title, onDone }: { title: string; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 2600);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onDone();
    window.addEventListener("keydown", esc);
    return () => { window.clearTimeout(t); window.removeEventListener("keydown", esc); };
  }, [onDone]);
  return (
    <div role="status" aria-live="polite" data-celebration="three" onClick={onDone}
      className="fixed inset-0 z-[80] flex cursor-pointer flex-col items-center justify-center bg-navy/80 px-6 text-center text-white backdrop-blur-[2px]">
      <Confetti />
      <HelmMark variant="reversed" className="helm-cheer-in h-28 w-auto md:h-36" />
      <div className="helm-cheer-up mt-6 text-[34px] font-extrabold tracking-[-0.03em] md:text-[46px]">{title}.</div>
      <div className="helm-cheer-up mt-2 max-w-md text-[15px] text-white/85 md:text-[17px]">Everything you picked for today is done. Steady hand on the wheel.</div>
      <div aria-hidden="true" className="relative mt-8 h-1 w-56 overflow-hidden rounded-full bg-white/15">
        <span className="helm-swell absolute inset-y-0 left-1/4 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[var(--brand-sunlight)] to-transparent" />
      </div>
    </div>
  );
}

/* ---------- streak, milestone, project, goal: pick a celebration ---------- */

async function loadDetail(win: Win): Promise<Detail> {
  if (win.kind === "milestone") {
    const { data: m } = await db().from("milestones").select("title,goal_id").eq("id", win.ref_key).maybeSingle();
    const { data: g } = m?.goal_id ? await db().from("goals").select("goal,purpose,project_id").eq("id", m.goal_id).maybeSingle() : { data: null };
    const { data: p } = g?.project_id ? await db().from("projects").select("title,purpose").eq("id", g.project_id).maybeSingle() : { data: null };
    const toward = p?.title ?? g?.goal;
    return { eyebrow: "Milestone reached", heading: m?.title ?? win.title, line: toward ? `A milestone toward ${toward}.` : undefined, why: p?.purpose ?? g?.purpose ?? null };
  }
  if (win.kind === "streak") {
    const id = win.ref_key.split(":")[0];
    const { data: d } = await db().from("disciplines").select("name,why").eq("id", id).maybeSingle();
    return { eyebrow: `${win.mark ?? ""}-${win.title.includes("weeks") ? "week" : "day"} streak`, heading: d?.name ?? win.title, line: `You kept it going ${win.title.split(":")[0]}.`, why: d?.why ?? null };
  }
  // Project or standalone goal: the recap.
  const isProject = win.kind === "project";
  const { data: p } = isProject
    ? await db().from("projects").select("title,purpose,start_date,created_at,area_id").eq("id", win.ref_key).maybeSingle()
    : { data: null };
  const { data: g } = await db().from("goals").select("id,goal,purpose,start_date,area_id")
    .eq(isProject ? "project_id" : "id", win.ref_key).maybeSingle();
  const areaId = p?.area_id ?? g?.area_id;
  const { data: area } = areaId ? await db().from("areas").select("name").eq("id", areaId).maybeSingle() : { data: null };
  const [actions, ms] = await Promise.all([
    db().from("items").select("id", { count: "exact", head: true }).eq(isProject ? "project_id" : "goal_id", win.ref_key).not("done_at", "is", null),
    g ? db().from("milestones").select("done_at").eq("goal_id", g.id) : Promise.resolve({ data: [] as { done_at: string | null }[] }),
  ]);
  const start = p?.start_date ?? g?.start_date ?? (p?.created_at ? p.created_at.slice(0, 10) : today());
  const end = today();
  const milestones = (ms.data ?? []) as { done_at: string | null }[];
  const fmt = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const stats = [
    { value: String(daysBetween(start, end)), label: "days" },
    { value: String(actions.count ?? 0), label: "actions done" },
    ...(milestones.length ? [{ value: `${milestones.filter((m) => m.done_at).length} / ${milestones.length}`, label: "milestones" }] : []),
  ];
  return {
    eyebrow: isProject ? "Project complete" : "Goal complete",
    heading: p?.title ?? g?.goal ?? win.title,
    why: p?.purpose ?? g?.purpose ?? null,
    stats,
    dates: [area?.name, `${fmt(start)} to ${fmt(end)}`].filter(Boolean).join(" · "),
  };
}

function NeedTag({ need }: { need: Need }) {
  const n = needInfo(need);
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ background: `color-mix(in srgb, ${n.color} 13%, white)`, color: `color-mix(in srgb, ${n.color} 72%, #0B2436)` }}>
      <i className="size-2 rounded-full" style={{ background: n.color }} />{n.label}
    </span>
  );
}

function PickCelebration({ win, onClose }: { win: Win; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { celebrations } = useCelebrations();
  const { wins } = useWins();
  const big = win.kind === "project" || win.kind === "goal";
  const size = sizeFor(win.kind);

  useEffect(() => { void loadDetail(win).then(setDetail); }, [win]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const ages = useMemo(() => needAges(wins, new Date()), [wins]);
  const nudge = useMemo(() => nudgeLine(ages), [ages]);
  const ranked = useMemo(() => rankMenu(celebrations, size, ages), [celebrations, size, ages]);
  const shown = all ? ranked : ranked.slice(0, 4);
  // Until Ryan taps one, the top offer is selected (it follows the ranking as wins load).
  const chosen = picked ?? ranked[0]?.id ?? null;

  const choose = async () => {
    const c = celebrations.find((x) => x.id === chosen);
    if (!c) return onClose();
    if (await pickCelebration(win, c)) notify({ message: `Celebrate: ${c.title}` });
    onClose();
  };

  const share = async () => {
    const text = [`${detail?.eyebrow ?? "Win"}: ${detail?.heading ?? win.title}`,
      detail?.stats?.map((s) => `${s.value} ${s.label}`).join(" · "), detail?.why ? `Why: ${detail.why}` : null].filter(Boolean).join("\n");
    try {
      if (navigator.share) await navigator.share({ title: detail?.heading ?? win.title, text });
      else { await navigator.clipboard.writeText(text); notify({ message: "Copied the recap" }); }
    } catch { /* closed the share sheet */ }
  };

  const options = (
    <div role="radiogroup" aria-label="Pick your celebration" className={big ? "grid gap-2 md:grid-cols-2" : "flex flex-col gap-2"}>
      {shown.map((c: Celebration) => {
        const on = c.id === chosen;
        return (
          <button key={c.id} type="button" role="radio" aria-checked={on} onClick={() => setPicked(c.id)}
            className={`flex min-h-12 items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-left text-sm transition-colors ${on ? "border-primary bg-primary-soft font-semibold" : "border-line bg-white hover:bg-surface-muted"}`}>
            <span className={`size-[18px] shrink-0 rounded-full border-[1.5px] ${on ? "border-[5px] border-primary" : "border-line-strong"}`} />
            <span className="flex-1">{c.title}</span>
            <NeedTag need={c.need} />
          </button>
        );
      })}
      {celebrations.length === 0 && <p className="text-sm text-muted">Your celebration menu is being set up…</p>}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy/45 md:items-center md:p-6" onClick={onClose}>
      {big && <Confetti count={50} />}
      <div role="dialog" aria-modal="true" aria-label={detail?.eyebrow ?? "Celebrate"} data-celebration={win.kind} onClick={(e) => e.stopPropagation()}
        className={`relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[20px] bg-white shadow-[0_24px_60px_rgba(11,36,54,0.25)] md:rounded-[18px] ${big ? "md:max-w-[720px]" : "md:max-w-[600px]"}`}>
        <button type="button" aria-label="Close" onClick={onClose}
          className={`absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full ${big ? "text-white/80 hover:bg-white/10" : "text-muted hover:bg-surface-muted"}`}>
          <X className="size-4" />
        </button>
        {big ? (
          <div className="flex items-center gap-5 bg-gradient-to-br from-navy to-[#1B4F7A] px-6 py-6 text-white md:px-8 md:py-7">
            <HelmMark variant="reversed" className="helm-cheer-in h-14 w-auto shrink-0 md:h-20" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#9FC3E6]">{detail?.eyebrow ?? ""}</div>
              <div className="mt-1 text-[24px] font-extrabold leading-tight tracking-[-0.02em] md:text-[30px]">{detail?.heading ?? win.title}</div>
              {detail?.dates && <div className="mt-1 text-sm text-white/80">{detail.dates}</div>}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-4 px-5 pt-6 md:px-7">
            <HelmMark className="helm-cheer-in h-12 w-auto shrink-0" />
            <div className="min-w-0 pr-8">
              <div className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted">{detail?.eyebrow ?? ""}</div>
              <div className="mt-0.5 text-[20px] font-bold leading-snug text-navy md:text-[22px]">{detail?.heading ?? win.title}</div>
            </div>
          </div>
        )}

        <div className={big ? "px-6 pb-6 pt-5 md:px-8 md:pb-7" : "px-5 pb-6 pt-4 md:px-7 md:pb-7"}>
          {detail?.stats && (
            <div className="grid grid-cols-3 gap-2">
              {detail.stats.map((s) => (
                <div key={s.label} className="flex flex-col items-center rounded-xl bg-bg px-2 py-3">
                  <b className="text-2xl text-navy">{s.value}</b><small className="text-xs text-muted">{s.label}</small>
                </div>
              ))}
            </div>
          )}
          {!big && detail?.line && <p className="text-sm text-text">{detail.line}</p>}
          {detail?.why && (
            big ? (
              <>
                <div className="mt-5 text-xs font-semibold text-muted">Your purpose when you started</div>
                <p className="mt-1 border-l-[3px] border-[var(--brand-sunlight)] pl-3 text-[15px] leading-relaxed text-navy">&ldquo;{detail.why}&rdquo;</p>
              </>
            ) : <p className="mt-1 text-sm leading-relaxed text-muted">Why it matters to you: &ldquo;{detail.why}&rdquo;</p>
          )}

          {nudge && (
            <div data-testid="needs-nudge" className="mt-4 flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 text-[13px] leading-relaxed"
              style={{ background: `color-mix(in srgb, ${needInfo(nudge.need).color} 7%, white)`, borderColor: `color-mix(in srgb, ${needInfo(nudge.need).color} 30%, white)` }}>
              <NeedTag need={nudge.need} /><span>{nudge.text} Helm put it first.</span>
            </div>
          )}

          <div className="mb-1.5 mt-5 text-xs font-semibold text-muted">{big ? "Celebrate it" : "Pick your celebration"}</div>
          {options}
          {!all && ranked.length > shown.length && (
            <button type="button" onClick={() => setAll(true)} className="mt-2 text-[13px] font-semibold text-primary">Show all {ranked.length} from my menu</button>
          )}

          {big && (
            <div className="mt-4 flex items-center gap-3 rounded-[10px] border border-dashed border-line bg-bg px-3.5 py-2.5">
              <Share2 className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <div className="flex-1 text-sm"><b>Share the win</b> <span className="text-muted">· send a short recap to anyone</span></div>
              <Button variant="secondary" size="sm" onClick={share}>Share…</Button>
            </div>
          )}

          <div className="mt-5 flex flex-col-reverse gap-3 md:flex-row md:items-center md:justify-between">
            <span className="text-[13px] text-muted">Picking it is your permission. It goes in your wins.</span>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={onClose} className="flex-1 md:flex-none">Later</Button>
              <Button onClick={choose} disabled={!chosen} className="flex-[2] md:flex-none">Celebrate</Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
