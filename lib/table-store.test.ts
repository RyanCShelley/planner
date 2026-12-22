import assert from "node:assert/strict";
import { test } from "node:test";
import { TableStoreRegistry, type TableLoadResult } from "./table-store.ts";

function harness() {
  const errors: string[] = [];
  const realtime = new Map<string, Set<() => void>>();
  let channelOpens = 0;
  let channelCloses = 0;

  const registry = new TableStoreRegistry({
    subscribeRealtime(table, onEvent) {
      channelOpens++;
      let set = realtime.get(table);
      if (!set) {
        set = new Set();
        realtime.set(table, set);
      }
      set.add(onEvent);
      return () => {
        channelCloses++;
        set?.delete(onEvent);
        if (set?.size === 0) realtime.delete(table);
      };
    },
    onError(msg) {
      errors.push(msg);
    },
  });

  const triggerRealtime = (table: string) => {
    for (const fn of realtime.get(table) ?? []) fn();
  };

  return {
    registry,
    errors,
    triggerRealtime,
    counts: () => ({ channelOpens, channelCloses, activeChannels: registry.stats().channels, activeStores: registry.stats().stores }),
  };
}

test("multiple subscribers to the same query share one fetch and one realtime channel", async () => {
  const h = harness();
  let fetches = 0;
  const load = async (): Promise<TableLoadResult<{ id: string }>> => {
    fetches++;
    return { data: [{ id: "1" }] };
  };

  const a = h.registry.acquire("projects", "projects:all", load);
  const b = h.registry.acquire("projects", "projects:all", load);
  assert.equal(a, b);

  let notifiedA = 0;
  let notifiedB = 0;
  const unsubA = a.subscribe(() => notifiedA++);
  const unsubB = b.subscribe(() => notifiedB++);

  await new Promise((r) => setTimeout(r, 0));
  assert.equal(fetches, 1);
  assert.equal(h.counts().channelOpens, 1);
  assert.equal(h.counts().activeChannels, 1);
  assert.deepEqual(a.snapshot(), [{ id: "1" }]);
  assert.equal(notifiedA, 1);
  assert.equal(notifiedB, 1);

  unsubA();
  assert.equal(h.counts().activeChannels, 1);
  unsubB();
  assert.equal(h.counts().activeChannels, 0);
  assert.equal(h.counts().activeStores, 0);
  assert.equal(h.counts().channelCloses, 1);
});

test("distinct queries on the same table still share one realtime channel", async () => {
  const h = harness();
  const s1 = h.registry.acquire("items", "items:open", async () => ({ data: [{ id: "a" }] }));
  const s2 = h.registry.acquire("items", "items:picks:2026-12-22", async () => ({ data: [{ id: "b" }] }));
  const u1 = s1.subscribe(() => {});
  const u2 = s2.subscribe(() => {});

  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.counts().activeChannels, 1);
  assert.equal(h.counts().activeStores, 2);

  u1();
  assert.equal(h.counts().activeChannels, 1);
  u2();
  assert.equal(h.counts().activeChannels, 0);
});

test("transient fetch errors report the error without wiping already-loaded rows", async () => {
  const h = harness();
  let fail = false;
  const store = h.registry.acquire("items", "items:test", async () =>
    fail ? { data: null, error: { message: "network blip" } } : { data: [{ id: "keep-me" }] },
  );
  const unsub = store.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(store.snapshot(), [{ id: "keep-me" }]);

  fail = true;
  await store.reload();
  assert.deepEqual(store.snapshot(), [{ id: "keep-me" }]);
  assert.deepEqual(h.errors, ["network blip"]);
  unsub();
});

test("scoped invalidation reloads only the named tables", async () => {
  const h = harness();
  let itemLoads = 0;
  let areaLoads = 0;
  const items = h.registry.acquire("items", "items:all", async () => ({ data: [{ n: ++itemLoads }] }));
  const areas = h.registry.acquire("areas", "areas:all", async () => ({ data: [{ n: ++areaLoads }] }));
  const u1 = items.subscribe(() => {});
  const u2 = areas.subscribe(() => {});
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(itemLoads, 1);
  assert.equal(areaLoads, 1);

  h.registry.invalidate("items");
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(itemLoads, 2);
  assert.equal(areaLoads, 1);

  h.registry.invalidate();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(itemLoads, 3);
  assert.equal(areaLoads, 2);

  u1();
  u2();
});

test("coalesces bursts of invalidations while a load is already in flight", async () => {
  const h = harness();
  let calls = 0;
  const resolvers: Array<() => void> = [];
  const store = h.registry.acquire("items", "items:burst", () => {
    const n = ++calls;
    return new Promise((resolve) => {
      resolvers.push(() => resolve({ data: [{ n }] }));
    });
  });

  const unsub = store.subscribe(() => {});
  assert.equal(calls, 1);
  // Three back-to-back invalidations while load #1 is in flight should coalesce into one follow-up load.
  h.registry.invalidate("items");
  h.triggerRealtime("items");
  h.registry.invalidate("items");
  assert.equal(calls, 1);

  resolvers.shift()!();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls, 2);
  assert.deepEqual(store.snapshot(), [{ n: 1 }]);

  resolvers.shift()!();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls, 2);
  assert.deepEqual(store.snapshot(), [{ n: 2 }]);
  unsub();
});
