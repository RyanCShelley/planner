"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, CalendarOff, CheckCircle2, Crosshair, ListTodo } from "lucide-react";
import { db, saveCheckin, useCheckins, useCompletedItems } from "@/lib/data";
import { today } from "@/lib/dates";
import { EditText } from "./plan-ui";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** The hub's one line for the day, kept on today's check-in. */
function FocusForDay() {
  const day = today();
  const { checkins } = useCheckins(day);
  const focus = checkins.find((c) => c.day === day)?.daily_focus ?? "";
  return (
    <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-white px-3.5 py-2.5 focus-within:border-primary">
      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary-soft text-primary">
        <Crosshair className="size-[18px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Focus for the Day</p>
        <EditText wrap value={focus} label="Focus for the Day" placeholder="What matters most today?"
          onSave={(v) => void saveCheckin(day, { daily_focus: v.trim().slice(0, 200) || null })}
          className="w-full bg-transparent text-base font-semibold text-navy outline-none placeholder:font-normal placeholder:text-muted md:text-[15px]" />
      </div>
    </div>
  );
}

/** Helm's header: greeting, the Focus for the Day, and the day's real counts, each opening Tasks with that filter. */
export function TodaySummary({ notScheduled, openToday, overdue, dateLabel }: {
  notScheduled: number; openToday: number; overdue: number; dateLabel: string;
}) {
  const [name, setName] = useState<string | null>(null);
  const [hello, setHello] = useState<string | null>(null);
  const { items: doneToday } = useCompletedItems(true);

  useEffect(() => {
    setHello(greeting(new Date().getHours()));
    db().auth.getUser().then(({ data }) => {
      const full = (data.user?.user_metadata?.full_name ?? data.user?.user_metadata?.name) as string | undefined;
      if (full) setName(full.split(" ")[0]);
    });
  }, []);

  const stats = [
    { href: "/actions?show=today", label: "Due Today", value: openToday, icon: ListTodo, well: "bg-primary-soft text-primary" },
    { href: "/actions?show=overdue", label: "Past Due", value: overdue, icon: AlertCircle, well: overdue ? "bg-danger-bg text-danger" : "bg-surface-muted text-muted" },
    { href: "/actions?show=nodate", label: "Not Scheduled", value: notScheduled, icon: CalendarOff, well: "bg-surface-muted text-navy" },
    { href: "/actions?show=today", label: "Done Today", value: doneToday.length, icon: CheckCircle2, well: "bg-success-bg text-success" },
  ];

  return (
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-medium text-muted">{hello ? `${hello}${name ? `, ${name}` : ""} · ` : ""}{dateLabel}</p>
        <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-navy">At the Helm</h1>
      </div>
      <FocusForDay />
      <section aria-labelledby="task-overview">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="task-overview" className="text-[11px] font-bold uppercase tracking-wider text-muted">Task Overview</h2>
          <Link href="/actions" className="text-xs font-semibold text-primary hover:underline">Open Tasks ›</Link>
        </div>
        <ul className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
          {stats.map(({ href, label, value, icon: Icon, well }) => (
            <li key={label}>
              <Link href={href} className="flex h-full items-center gap-3 rounded-[var(--radius-card)] border border-line bg-white p-3 transition-colors hover:border-line-strong md:p-4">
                <span className={`grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] ${well}`}>
                  <Icon className="size-[18px]" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xl font-semibold leading-6 text-navy">{value}</span>
                  <span className="block text-xs leading-4 text-muted">{label}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
