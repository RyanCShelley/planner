import assert from "node:assert/strict";
import { test } from "node:test";
import { OfflineWriteQueue, type QueueStorage } from "./offline-queue.ts";

function memoryStorage(): QueueStorage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test("OfflineWriteQueue coalesces note edits and completes offline-created items cleanly", async () => {
  const storage = memoryStorage();
  const q = new OfflineWriteQueue(storage, false);

  q.enqueueCreateItem("temp-1", { title: "Buy milk", due_date: "2026-12-23" });
  q.enqueueCompleteItem("temp-1"); // should mark temp-1 done on the create payload instead of adding a second op
  q.enqueueUpdateNote("note-1", { title: "Devotional" });
  q.enqueueUpdateNote("note-1", { fields: [{ q: "Prayer", a: "Lord guide my steps." }] });

  assert.equal(q.snapshot().pendingCount, 2);
  const ops = q.list();
  assert.equal(ops[0].kind, "create_item");
  assert.ok(ops[0].kind === "create_item" && typeof ops[0].row.done_at === "string");
  assert.equal(ops[1].kind, "update_note");
  assert.deepEqual(ops[1].kind === "update_note" ? ops[1].patch : null, {
    title: "Devotional",
    fields: [{ q: "Prayer", a: "Lord guide my steps." }],
  });

  // Reloading from storage preserves queued entries across page reloads.
  const q2 = new OfflineWriteQueue(storage, true);
  assert.equal(q2.snapshot().pendingCount, 2);

  const replayed: string[] = [];
  const result = await q2.flush(async (m) => {
    replayed.push(m.kind);
    return { ok: true };
  });
  assert.deepEqual(replayed, ["create_item", "update_note"]);
  assert.equal(result.synced, 2);
  assert.equal(result.remaining, 0);
  assert.deepEqual(result.tables.sort(), ["items", "notes"]);
  assert.equal(q2.snapshot().pendingCount, 0);
});

test("OfflineWriteQueue retains remaining entries on retryable network failures", async () => {
  const storage = memoryStorage();
  const q = new OfflineWriteQueue(storage, true);

  q.enqueueCompleteItem("item-1");
  q.enqueueCompleteItem("item-2");

  let calls = 0;
  const first = await q.flush(async () => {
    calls++;
    if (calls === 1) return { ok: true };
    return { ok: false, retryable: true, error: "Still offline" };
  });

  assert.equal(first.synced, 1);
  assert.equal(first.remaining, 1);
  assert.equal(q.snapshot().pendingCount, 1);
  assert.equal(q.snapshot().lastError, "Still offline");

  const second = await q.flush(async () => ({ ok: true }));
  assert.equal(second.synced, 1);
  assert.equal(second.remaining, 0);
  assert.equal(q.snapshot().pendingCount, 0);
});
