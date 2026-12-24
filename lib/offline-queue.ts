// Durable offline write queue + FIFO auto-sync engine.
// Queues task creations, task completions, and note/journal edits made while offline,
// coalesces repeated edits to the same note, and replays cleanly when connection returns.

export type OfflineMutation =
  | {
      id: string;
      kind: "create_item";
      tempId: string;
      row: Record<string, unknown>;
      createdAt: number;
    }
  | {
      id: string;
      kind: "complete_item";
      itemId: string;
      createdAt: number;
    }
  | {
      id: string;
      kind: "update_note";
      noteId: string;
      patch: Record<string, unknown>;
      createdAt: number;
    };

export type QueueStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export type OfflineSyncSnapshot = {
  online: boolean;
  pendingCount: number;
  syncing: boolean;
  lastSyncedCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
};

export type FlushRunner = (mutation: OfflineMutation) => Promise<{ ok: boolean; retryable?: boolean; error?: string }>;

const STORAGE_KEY = "helm:offline-queue:v1";

function uid(): string {
  return `oq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export class OfflineWriteQueue {
  private storage: QueueStorage | null;
  private items: OfflineMutation[] = [];
  private listeners = new Set<() => void>();
  private syncing = false;
  private online = true;
  private lastSyncedCount = 0;
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;
  private cachedSnapshot: OfflineSyncSnapshot | null = null;

  constructor(storage: QueueStorage | null, initialOnline = true) {
    this.storage = storage;
    this.online = initialOnline;
    this.items = this.load();
  }

  private load(): OfflineMutation[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as OfflineMutation[]) : [];
    } catch {
      return [];
    }
  }

  private persist() {
    if (!this.storage) return;
    try {
      if (this.items.length === 0) this.storage.removeItem(STORAGE_KEY);
      else this.storage.setItem(STORAGE_KEY, JSON.stringify(this.items));
    } catch {
      // Ignore quota errors in restricted storage modes.
    }
  }

  private emit() {
    this.cachedSnapshot = null;
    this.listeners.forEach((l) => l());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  snapshot = (): OfflineSyncSnapshot => {
    if (!this.cachedSnapshot) {
      this.cachedSnapshot = {
        online: this.online,
        pendingCount: this.items.length,
        syncing: this.syncing,
        lastSyncedCount: this.lastSyncedCount,
        lastSyncedAt: this.lastSyncedAt,
        lastError: this.lastError,
      };
    }
    return this.cachedSnapshot;
  };

  list(): OfflineMutation[] {
    return [...this.items];
  }

  setOnline(online: boolean) {
    if (this.online === online) return;
    this.online = online;
    if (online) this.lastError = null;
    this.emit();
  }

  enqueueCreateItem(tempId: string, row: Record<string, unknown>) {
    this.items.push({
      id: uid(),
      kind: "create_item",
      tempId,
      row,
      createdAt: Date.now(),
    });
    this.persist();
    this.emit();
  }

  enqueueCompleteItem(itemId: string) {
    // If the task was created offline and hasn't synced yet, mark its queued creation done directly.
    const pendingCreate = this.items.find((m) => m.kind === "create_item" && m.tempId === itemId);
    if (pendingCreate && pendingCreate.kind === "create_item") {
      pendingCreate.row = { ...pendingCreate.row, done_at: new Date().toISOString() };
      this.persist();
      this.emit();
      return;
    }
    // Avoid duplicating a completion for the same item.
    if (this.items.some((m) => m.kind === "complete_item" && m.itemId === itemId)) return;
    this.items.push({
      id: uid(),
      kind: "complete_item",
      itemId,
      createdAt: Date.now(),
    });
    this.persist();
    this.emit();
  }

  enqueueUpdateNote(noteId: string, patch: Record<string, unknown>) {
    // Coalesce repeated offline autosaves for the same note into one latest write.
    const existing = this.items.find((m) => m.kind === "update_note" && m.noteId === noteId);
    if (existing && existing.kind === "update_note") {
      existing.patch = { ...existing.patch, ...patch };
      existing.createdAt = Date.now();
    } else {
      this.items.push({
        id: uid(),
        kind: "update_note",
        noteId,
        patch,
        createdAt: Date.now(),
      });
    }
    this.persist();
    this.emit();
  }

  clear() {
    this.items = [];
    this.lastError = null;
    this.lastSyncedCount = 0;
    this.persist();
    this.emit();
  }

  async flush(runner: FlushRunner): Promise<{ synced: number; remaining: number; tables: string[] }> {
    if (this.syncing || this.items.length === 0 || !this.online) {
      return { synced: 0, remaining: this.items.length, tables: [] };
    }
    this.syncing = true;
    this.lastError = null;
    this.emit();

    let synced = 0;
    const touched = new Set<string>();

    try {
      while (this.items.length > 0 && this.online) {
        const next = this.items[0];
        let res: { ok: boolean; retryable?: boolean; error?: string };
        try {
          res = await runner(next);
        } catch (err) {
          res = {
            ok: false,
            retryable: true,
            error: err instanceof Error ? err.message : "Network error while syncing.",
          };
        }

        if (res.ok) {
          this.items.shift();
          synced++;
          if (next.kind === "update_note") touched.add("notes");
          else {
            touched.add("items");
            if (next.kind === "complete_item") touched.add("item_completions");
          }
          this.persist();
          this.emit();
          continue;
        }

        if (res.retryable) {
          this.lastError = res.error ?? "Waiting for a steadier connection to finish syncing.";
          break;
        }

        // Permanent validation/404 error: drop the unreplayable mutation so it doesn't block the queue forever.
        this.items.shift();
        this.lastError = res.error ?? "One offline change could not be applied.";
        this.persist();
        this.emit();
      }

      if (synced > 0) {
        this.lastSyncedCount = synced;
        this.lastSyncedAt = Date.now();
      }
      return { synced, remaining: this.items.length, tables: [...touched] };
    } finally {
      this.syncing = false;
      this.emit();
    }
  }
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

const browserStorage: QueueStorage | null =
  typeof window !== "undefined" && typeof window.localStorage !== "undefined" ? window.localStorage : null;

export const offlineQueue = new OfflineWriteQueue(
  browserStorage,
  typeof navigator === "undefined" ? true : navigator.onLine !== false,
);
