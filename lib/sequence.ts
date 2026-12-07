import type { ChunkOrder, Item } from "./types";

/** One chunk of a project's plan, in order, with its actions in order. */
export type PlanChunk = { name: string; why: string; items: Item[]; done: boolean };

export type Plan = {
  chunks: PlanChunk[];
  /** Actions parked on the Maybe shelf (open ones first). */
  maybes: Item[];
  /** "2.1" style step numbers by action id (Maybe-shelf actions have none). */
  steps: Map<string, string>;
  /** The first open action whose prerequisite (if any) is done. */
  upNext: string | null;
};

const bySeq = (a: Item, b: Item) =>
  (a.seq ?? Number.MAX_SAFE_INTEGER) - (b.seq ?? Number.MAX_SAFE_INTEGER) || a.created_at.localeCompare(b.created_at);

/**
 * A project's Massive Action Plan in order of operations: chunks in the approved order (chunk_order), then any
 * newer chunks as they first appeared, then unlabeled actions under "Other"; actions by seq, newest unsequenced last.
 */
export function orderPlan(items: Item[], chunkOrder: ChunkOrder[] = []): Plan {
  const maybes = items.filter((i) => i.maybe).sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || bySeq(a, b));
  const groups = new Map<string, Item[]>();
  for (const item of [...items].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (item.maybe) continue;
    const key = item.chunk ?? "";
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const why = new Map(chunkOrder.map((c) => [c.name, c.why ?? ""]));
  const names = [
    ...chunkOrder.map((c) => c.name).filter((n) => groups.has(n)),
    ...[...groups.keys()].filter((n) => n && !why.has(n)),
    ...(groups.has("") ? [""] : []),
  ];
  const chunks = [...new Set(names)].map((name) => {
    const list = (groups.get(name) ?? []).sort(bySeq);
    return { name, why: why.get(name) ?? "", items: list, done: list.every((i) => i.done_at) };
  });
  const steps = new Map<string, string>();
  chunks.forEach((c, ci) => c.items.forEach((i, ii) => steps.set(i.id, `${ci + 1}.${ii + 1}`)));
  const byId = new Map(items.map((i) => [i.id, i]));
  const ready = (i: Item) => {
    const before = i.waits_on ? byId.get(i.waits_on) : undefined;
    return !before || !!before.done_at || !!before.maybe;
  };
  const upNext = chunks.flatMap((c) => c.items).find((i) => !i.done_at && ready(i))?.id ?? null;
  return { chunks, maybes, steps, upNext };
}

/** Actions that sit before the action they wait on, given an order of ids. */
export function outOfOrder(order: string[], waits: Map<string, string>): Set<string> {
  const pos = new Map(order.map((id, n) => [id, n]));
  const bad = new Set<string>();
  for (const [id, on] of waits) {
    const a = pos.get(id);
    const b = pos.get(on);
    if (a !== undefined && b !== undefined && a < b) bad.add(id);
  }
  return bad;
}
