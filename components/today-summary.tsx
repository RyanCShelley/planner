"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle2, Inbox, ListTodo } from "lucide-react";
import { db, useCompletedItems } from "@/lib/data";

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Home / Today header (HELM-DESIGN.md §6): compact greeting, Capture, and real counts only. */
export function TodaySummary({ inboxCount, openToday, overdue, dateLabel, title, showStats = true }: {
  inboxCount: number; openToday: number; overdue: number; dateLabel: string;
  /** The page title; Today passes its day switcher. */
  title?: ReactNode;
  /** The counts are about today, so they hide while another day is open. */
  showStats?: boolean;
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
    { href: "/inbox", label: "To process", value: inboxCount, icon: Inbox, well: "bg-primary-soft text-primary" },
    { href: "#today-tasks", label: overdue ? `Open today · ${overdue} overdue` : "Open today", value: openToday + overdue, icon: ListTodo, well: "bg-surface-muted text-navy" },
    { href: "#completed-today", label: "Done today", value: doneToday.length, icon: CheckCircle2, well: "bg-success-bg text-success" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-muted">{hello ? `${hello}${name ? `, ${name}` : ""} · ` : ""}{dateLabel}</p>
          {title ?? <h1 className="text-[28px] font-bold leading-9 tracking-[-0.02em] text-navy">Today</h1>}
        </div>
      </div>
      {showStats && <ul className="grid grid-cols-3 gap-2 md:gap-3">
        {stats.map(({ href, label, value, icon: Icon, well }) => (
          <li key={label}>
            <Link href={href} className="flex h-full flex-col gap-1.5 rounded-[var(--radius-card)] border border-line bg-white p-3 transition-colors hover:border-line-strong md:flex-row md:items-center md:gap-3 md:p-4">
              <span className={`grid size-8 shrink-0 md:size-9 place-items-center rounded-[var(--radius-control)] ${well}`}>
                <Icon className="size-[18px]" strokeWidth={2} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-xl font-semibold leading-6 text-navy">{value}</span>
                <span className="block text-xs leading-4 text-muted">{label}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>}
    </div>
  );
}
