"use client";

// When the daily prompts (morning and End the day pushes) arrive.
import { saveUserSettings, useUserSettings } from "@/lib/data";

export function PromptSettings() {
  const settings = useUserSettings();
  const on = settings?.daily_prompts ?? true;
  const morning = (settings?.morning_time ?? "07:30").slice(0, 5);
  const evening = (settings?.evening_time ?? "16:00").slice(0, 5);
  const input = "h-9 rounded-[var(--radius-control)] border border-line bg-white px-2 text-sm text-navy outline-none focus:border-primary";
  return (
    <fieldset className="space-y-2 border-t border-line pt-3 text-sm">
      <legend className="sr-only">Daily prompts</legend>
      <label className="flex items-center gap-2 font-medium text-navy">
        <input type="checkbox" checked={on} onChange={(e) => void saveUserSettings({ daily_prompts: e.target.checked })} className="size-4 accent-[var(--primary)]" />
        Daily prompts on this account&apos;s devices
      </label>
      {on && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted">
          <label className="flex items-center gap-2">Pick up to three (weekdays) at
            <input type="time" value={morning} onChange={(e) => e.target.value && void saveUserSettings({ morning_time: e.target.value })} className={input} />
          </label>
          <label className="flex items-center gap-2">End the day (weekdays) at
            <input type="time" value={evening} onChange={(e) => e.target.value && void saveUserSettings({ evening_time: e.target.value })} className={input} />
          </label>
        </div>
      )}
    </fieldset>
  );
}
