"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Anchor, CalendarDays, Clock, CalendarRange, Inbox, Sun, Sunrise, Zap, type LucideIcon } from "lucide-react";
import { useBlocks } from "@/lib/data";
import { addDays, nextMonday, today, weekStart } from "@/lib/dates";
import {
  INBOX_WHEN, inBlock, inMonth, inWeek, monthName, nextSlot, onDate, slotTime, SOMEDAY_WHEN, suggest, weekday, weekNumber, weekRange,
  type When,
} from "@/lib/when";

type Option = { key: string; label: string; detail: string; icon?: LucideIcon; when: When | null; selected?: boolean };

const same = (a: When, b: When) =>
  a.due_date === b.due_date && !!a.someday === !!b.someday && (a.due_window ?? null) === (b.due_window ?? null)
  && (a.block_id ?? null) === (b.block_id ?? null);

/**
 * One place to schedule a task: type a date, time or Focus Slot ("fri 3pm", "dec 12", "deep work"),
 * or pick ASAP, Today, Tomorrow, This week, Next week, This month or Someday. Used by the task card,
 * Capture, the row's calendar button (Mac) and the swipe sheet (iPhone).
 */
export function SchedulePicker({ value, onPick, onTime, autoFocus = false, className = "" }: {
  value: When;
  /** A choice was made: the caller usually closes the picker. */
  onPick: (when: When) => void;
  /** Shows a Time row; a time with no day (or a week/month) puts the task on today. */
  onTime?: (when: When) => void;
  autoFocus?: boolean;
  className?: string;
}) {
  const t = today();
  const { blocks } = useBlocks(t, addDays(t, 13));
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Focus the field for typing on a Mac; on a phone that would pop the keyboard over the choices.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, [autoFocus]);

  const options = useMemo<Option[]>(() => {
    if (text.trim()) {
      const found = suggest(text, blocks, t);
      return found.length ? found.map((s) => ({ ...s, when: s.when })) : [{ key: "none", label: "No match", detail: "Try “fri 3pm”, “dec 12” or a Focus Slot", when: null }];
    }
    const slot = nextSlot(blocks);
    const monday = weekStart(t);
    const next = nextMonday(t);
    const list: Option[] = [
      { key: "asap", label: "ASAP", icon: Zap, detail: slot ? `${slot.name} · ${slotTime(slot)}` : "No slot today", when: slot ? inBlock(slot) : null },
      { key: "today", label: "Today", icon: Sun, detail: weekday(t), when: onDate(t) },
      { key: "tomorrow", label: "Tomorrow", icon: Sunrise, detail: weekday(addDays(t, 1)), when: onDate(addDays(t, 1)) },
      { key: "week", label: "This week", icon: CalendarRange, detail: `W${weekNumber(monday)}, ${weekRange(monday)}`, when: inWeek(monday) },
      { key: "next-week", label: "Next week", icon: CalendarRange, detail: `W${weekNumber(next)}, ${weekRange(next)}`, when: inWeek(next) },
      { key: "month", label: "This month", icon: CalendarDays, detail: monthName(t), when: inMonth(t) },
      { key: "someday", label: "Someday", icon: Anchor, detail: "", when: SOMEDAY_WHEN },
    ];
    if (value.due_date || value.block_id || value.someday) list.push({ key: "inbox", label: "Back to Inbox", icon: Inbox, detail: "", when: INBOX_WHEN });
    return list.map((option) => ({ ...option, selected: !!option.when && option.key !== "inbox" && option.key !== "asap" && same(option.when, value) }));
  }, [text, blocks, t, value]);

  const enabled = options.map((option, index) => (option.when ? index : -1)).filter((index) => index >= 0);
  const current = enabled.includes(active) ? active : enabled[0] ?? -1;
  const move = (step: number) => {
    if (!enabled.length) return;
    const at = enabled.indexOf(current);
    setActive(enabled[(at + step + enabled.length) % enabled.length]);
  };
  const pick = (option: Option | undefined) => {
    if (!option?.when) return;
    setText("");
    onPick(option.when);
  };

  return (
    <div className={`overflow-hidden rounded-[var(--radius-card)] border border-line bg-white text-sm ${className}`}>
      <input
        role="combobox" aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={current >= 0 ? `${listId}-${options[current]?.key}` : undefined}
        aria-label="Type a date, time or Focus Slot" placeholder="Type a date, time or Focus Slot"
        ref={inputRef} value={text}
        onChange={(event) => { setText(event.target.value); setActive(0); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            move(event.key === "ArrowDown" ? 1 : -1);
          } else if (event.key === "Enter") {
            event.preventDefault();
            pick(options[current]);
          }
        }}
        className="block min-h-11 w-full border-0 border-b border-line bg-transparent px-3 text-base text-navy outline-none placeholder:text-muted focus:bg-surface-muted/40 md:text-sm"
      />
      <ul id={listId} role="listbox" aria-label="Schedule" className="p-1">
        {options.map((option, index) => {
          const Icon = option.icon;
          return (
            <li key={option.key} id={`${listId}-${option.key}`} role="option" aria-selected={option.selected ?? false} aria-disabled={!option.when}
              onMouseEnter={() => option.when && setActive(index)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(option)}
              className={`flex min-h-11 items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 md:min-h-9
                ${option.when ? "cursor-pointer text-navy" : "cursor-default text-muted"}
                ${index === current && option.when ? "bg-surface-muted" : ""}
                ${option.key === "asap" && !text ? "mb-1 border-b border-line pb-1" : ""}
                ${option.key === "inbox" ? "mt-1 border-t border-line pt-1" : ""}`}>
              {Icon && <Icon className={`size-4 shrink-0 ${option.selected ? "text-primary" : "text-muted"}`} aria-hidden="true" />}
              <span className={`min-w-0 flex-1 truncate ${option.selected ? "font-semibold text-primary" : "font-medium"}`}>{option.label}</span>
              {option.detail && <span className="shrink-0 text-xs text-muted">{option.detail}</span>}
            </li>
          );
        })}
      </ul>
      {!text && (
        <label className="flex min-h-11 items-center gap-2.5 border-t border-line px-3.5 text-muted md:min-h-10">
          <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 font-medium text-navy">Pick a date</span>
          <input type="date" aria-label="Pick a date" value={value.due_window ? "" : value.due_date ?? ""}
            onChange={(event) => event.target.value && onPick(onDate(event.target.value, value.due_date === event.target.value ? value.due_time : null))}
            className="min-h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-base text-navy md:text-sm" />
        </label>
      )}
      {!text && onTime && (
        <label className="flex min-h-11 items-center gap-2.5 border-t border-line px-3.5 text-muted md:min-h-10">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 font-medium text-navy">Time</span>
          <input type="time" aria-label="Time" value={value.due_window ? "" : value.due_time?.slice(0, 5) ?? ""}
            onChange={(event) => {
              const time = event.target.value ? `${event.target.value}:00` : null;
              const day = value.due_date && !value.due_window ? value.due_date : t;
              onTime(time ? { ...onDate(day, time), block_id: value.due_date === day ? value.block_id : null } : { ...value, due_time: null });
            }}
            className="min-h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-base text-navy md:text-sm" />
        </label>
      )}
    </div>
  );
}
