// Shared table store for Supabase lists: deduplicates queries across components, keeps one realtime
// channel per table, drops out-of-order responses, preserves loaded rows on transient errors, and
// supports table-scoped invalidation.

export type TableLoadResult<T> = {
  data: T[] | null;
  error?: { message: string } | null;
};

export type TableStoreHost = {
  /** Opens one realtime subscription for `table`, calling `onEvent` on changes; returns an unsubscribe fn. */
  subscribeRealtime: (table: string, onEvent: () => void) => () => void;
  /** Surfaces a fetch error message to the user. */
  onError: (message: string) => void;
};

export type QueryHandle<T> = {
  snapshot: () => T[] | null;
  subscribe: (listener: () => void) => () => void;
  reload: () => Promise<void>;
};

type InternalStore<T> = QueryHandle<T> & {
  table: string;
  key: string;
  active: () => boolean;
  clear: () => void;
};

export class TableStoreRegistry {
  private host: TableStoreHost;
  private tableListeners = new Map<string, Set<() => void>>();
  private tableUnsubs = new Map<string, () => void>();
  private stores = new Map<string, InternalStore<unknown>>();

  constructor(host: TableStoreHost) {
    this.host = host;
  }

  /** Subscribe a callback to realtime & invalidation events for `table` using a single shared channel per table. */
  subscribeTable(table: string, onChange: () => void): () => void {
    let set = this.tableListeners.get(table);
    if (!set) {
      set = new Set();
      this.tableListeners.set(table, set);
      const unsub = this.host.subscribeRealtime(table, () => this.notifyTable(table));
      this.tableUnsubs.set(table, unsub);
    }
    set.add(onChange);
    return () => {
      const cur = this.tableListeners.get(table);
      if (!cur) return;
      cur.delete(onChange);
      if (cur.size === 0) {
        this.tableListeners.delete(table);
        const unsub = this.tableUnsubs.get(table);
        this.tableUnsubs.delete(table);
        unsub?.();
      }
    };
  }

  /** Acquire a shared query store keyed by `key`. Multiple mounted callers share one load and one channel. */
  acquire<T>(table: string, key: string, load: () => PromiseLike<TableLoadResult<T>>): QueryHandle<T> {
    const existing = this.stores.get(key) as InternalStore<T> | undefined;
    if (existing) return existing;

    let rows: T[] | null = null;
    let asked = 0;
    let inFlight: Promise<void> | null = null;
    let dirty = false;
    let disposed = false;
    let unsubTable: (() => void) | null = null;
    const listeners = new Set<() => void>();

    const emit = () => {
      listeners.forEach((l) => l());
    };

    const reload = (): Promise<void> => {
      if (disposed) return Promise.resolve();
      if (inFlight) {
        dirty = true;
        return inFlight;
      }
      const mine = ++asked;
      const run = (async () => {
        try {
          const res = await load();
          if (disposed || mine !== asked) return;
          if (res.error) {
            this.host.onError(res.error.message);
            // Preserve previously loaded rows on transient errors; only clear initial null so loading ends.
            if (rows === null) {
              rows = [];
              emit();
            }
            return;
          }
          rows = res.data ?? [];
          emit();
        } catch (err) {
          if (disposed || mine !== asked) return;
          this.host.onError(err instanceof Error ? err.message : "Could not load data.");
          if (rows === null) {
            rows = [];
            emit();
          }
        } finally {
          inFlight = null;
          if (dirty && !disposed && listeners.size > 0) {
            dirty = false;
            void reload();
          }
        }
      })();
      inFlight = run;
      return run;
    };

    const store: InternalStore<T> = {
      table,
      key,
      snapshot: () => rows,
      reload,
      active: () => listeners.size > 0,
      clear: () => {
        asked++;
        dirty = false;
        rows = null;
        emit();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        if (!unsubTable) {
          disposed = false;
          unsubTable = this.subscribeTable(table, () => void reload());
          void reload();
        }
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0) {
            disposed = true;
            dirty = false;
            unsubTable?.();
            unsubTable = null;
            if (this.stores.get(key) === (store as InternalStore<unknown>)) {
              this.stores.delete(key);
            }
          }
        };
      },
    };

    this.stores.set(key, store as InternalStore<unknown>);
    return store;
  }

  /** Reload active queries for specific tables, or all tables when omitted. */
  invalidate(tables?: string | string[]) {
    if (!tables) {
      for (const table of [...this.tableListeners.keys()]) this.notifyTable(table);
      return;
    }
    const list = Array.isArray(tables) ? tables : [tables];
    for (const table of new Set(list)) this.notifyTable(table);
  }

  /** Clear cached rows across all active stores (for example on sign-out). */
  reset() {
    for (const store of this.stores.values()) store.clear();
  }

  /** Diagnostics for tests. */
  stats() {
    return { channels: this.tableUnsubs.size, stores: this.stores.size };
  }

  private notifyTable(table: string) {
    const set = this.tableListeners.get(table);
    if (!set) return;
    for (const fn of [...set]) fn();
  }
}
