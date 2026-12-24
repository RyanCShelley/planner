// Builds and pushes a lightweight Today snapshot to the native iOS WidgetKit extension via App Group storage.
// Safe no-op on the web; runs only inside the Capacitor iPhone app (IN_APP).

import type { Item } from "./types";

export type WidgetTask = {
  id: string;
  title: string;
  dueTime: string | null;
  must: boolean;
};

export type WidgetSnapshot = {
  day: string;
  focus: string;
  dueTodayCount: number;
  lateCount: number;
  topTasks: WidgetTask[];
  updatedAt: string;
};

/** Build a compact, secret-free Today summary for iOS Home Screen & Lock Screen widgets. */
export function buildWidgetSnapshot({
  day,
  focus,
  items,
  nowIso = new Date().toISOString(),
}: {
  day: string;
  focus: string | null | undefined;
  items: Pick<Item, "id" | "title" | "due_date" | "due_time" | "done_at" | "someday" | "maybe" | "idea" | "work" | "must" | "parent_id">[];
  nowIso?: string;
}): WidgetSnapshot {
  const openPersonal = items.filter(
    (i) => !i.done_at && !i.someday && !i.maybe && !i.idea && !i.work && !i.parent_id,
  );
  const dueToday = openPersonal.filter((i) => i.due_date === day);
  const late = openPersonal.filter((i) => Boolean(i.due_date) && i.due_date! < day);

  // Order Today's top tasks: must-dos first, then timed tasks, then remaining.
  const ordered = [...dueToday].sort((a, b) => {
    const mustDiff = Number(Boolean(b.must)) - Number(Boolean(a.must));
    if (mustDiff !== 0) return mustDiff;
    const at = a.due_time ?? "99:99";
    const bt = b.due_time ?? "99:99";
    return at.localeCompare(bt);
  });

  return {
    day,
    focus: (focus ?? "").trim().slice(0, 120),
    dueTodayCount: dueToday.length,
    lateCount: late.length,
    topTasks: ordered.slice(0, 3).map((i) => ({
      id: i.id,
      title: i.title.slice(0, 90),
      dueTime: i.due_time ? i.due_time.slice(0, 5) : null,
      must: Boolean(i.must),
    })),
    updatedAt: nowIso,
  };
}

type WidgetBridge = {
  saveSnapshot: (opts: { payload: string }) => Promise<void>;
  clearSnapshot: () => Promise<void>;
};

function getNativeBridge(): WidgetBridge | null {
  if (process.env.NEXT_PUBLIC_HELM_APP !== "1" || typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: { Plugins?: { HelmWidgetBridge?: WidgetBridge } } }).Capacitor;
  return cap?.Plugins?.HelmWidgetBridge ?? null;
}

/** Push the latest Today snapshot into the iOS App Group and trigger WidgetCenter timeline reload. */
export async function pushWidgetSnapshot(snapshot: WidgetSnapshot): Promise<void> {
  const bridge = getNativeBridge();
  if (!bridge) return;
  try {
    await bridge.saveSnapshot({ payload: JSON.stringify(snapshot) });
  } catch {
    // Never interrupt app UI if widget bridge is unavailable.
  }
}

/** Wipe widget data on sign-out so no personal task titles remain on the Home Screen. */
export async function clearWidgetSnapshot(): Promise<void> {
  const bridge = getNativeBridge();
  if (!bridge) return;
  try {
    await bridge.clearSnapshot();
  } catch {
    // Ignore errors when bridge is unavailable.
  }
}
