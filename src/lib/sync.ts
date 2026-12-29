import {
  applySync,
  canSync,
  enqueueMissing,
  getSyncMeta,
  linkAccount,
  loadAndSeedDatabase,
  onLocalChange,
  readOutbox,
  resetForAccount,
  type HydratedState,
} from "./db";
import { MAX_CHANGES, type SyncResponse, type SyncUser } from "./sync-types";

export type SyncState =
  | "checking"
  | "signed-out"
  | "syncing"
  | "synced"
  | "offline"
  | "error"
  | "other-account"
  | "unavailable";

export interface SyncStatus {
  state: SyncState;
  user: SyncUser | null;
  lastSyncedAt: number | null;
  message: string | null;
}

interface SyncHooks {
  /** Write any debounced edits so they are included in the upload. */
  flushLocal: () => Promise<void>;
  onRemoteChange: (state: HydratedState) => void;
}

/** Stay well under the 4.5 MB request limit on Vercel. */
const MAX_BATCH_CHARS = 1_000_000;
const PUSH_DELAY_MS = 4_000;

let status: SyncStatus = {
  state: "checking",
  user: null,
  lastSyncedAt: null,
  message: null,
};
const listeners = new Set<() => void>();
let hooks: SyncHooks | null = null;
let running: Promise<void> | null = null;
let rerun = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSyncStatus(): SyncStatus {
  return status;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

async function call<T>(body?: unknown): Promise<T> {
  const response = await fetch("/api/sync", {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await response.json().catch(() => null);
  if (!response.ok || !json) {
    throw new HttpError(response.status, json?.error ?? "Sync failed.");
  }
  return json as T;
}

async function exchange(userId: string): Promise<{ changed: boolean; rejected: number }> {
  let changed = false;
  let rejected = 0;
  for (;;) {
    const meta = await getSyncMeta();
    if (meta?.userId !== userId) throw new Error("Account changed during sync.");
    const changes = await readOutbox(MAX_CHANGES, MAX_BATCH_CHARS);
    const response = await call<SyncResponse>({ userId, cursor: meta.cursor, changes });
    if (await applySync(userId, changes, response)) changed = true;
    rejected += response.rejected;
    if (changes.length === 0 && !response.hasMore) return { changed, rejected };
  }
}

async function runSync(identify: boolean): Promise<void> {
  if (!canSync()) {
    setStatus({ state: "unavailable", message: "This browser is blocking app storage." });
    return;
  }
  const meta = await getSyncMeta();
  // Never contact the server for people who don't use cloud sync
  if (!meta && !identify) return;

  try {
    setStatus({ state: status.user ? "syncing" : "checking", message: null });
    let user = status.user;
    if (!user || identify) {
      user = (await call<{ user: SyncUser }>()).user;
      setStatus({ user });
    }
    if (meta && meta.userId !== user.id) {
      setStatus({ state: "other-account" });
      return;
    }
    setStatus({ state: "syncing" });
    await hooks?.flushLocal();
    if (!meta) await linkAccount(user.id);
    const { changed, rejected } = await exchange(user.id);
    if (changed) hooks?.onRemoteChange(await loadAndSeedDatabase());
    setStatus({
      state: "synced",
      lastSyncedAt: Date.now(),
      message: rejected > 0 ? `${rejected} item(s) could not be uploaded.` : null,
    });
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) {
      setStatus({ state: "signed-out", user: null });
    } else if (err instanceof HttpError && err.status === 503 && !status.user) {
      setStatus({ state: "unavailable", message: err.message });
    } else if (err instanceof HttpError && err.status === 409) {
      // Another tab signed in to a different account
      setStatus({ state: "other-account", user: null });
    } else if (err instanceof TypeError || !navigator.onLine) {
      setStatus({ state: "offline" });
    } else {
      setStatus({ state: "error", message: err instanceof Error ? err.message : "Sync failed." });
    }
  }
}

/**
 * Sync now; overlapping calls share one run, then run once more to catch later edits.
 * Pass identify to ask the server who is signed in (after sign-in, or to show the panel).
 */
export async function syncNow(identify = false): Promise<void> {
  if (running) {
    rerun = true;
    await running;
    if (identify) return syncNow(true);
    return;
  }
  running = (async () => {
    let first = true;
    do {
      rerun = false;
      await runSync(identify && first);
      first = false;
    } while (rerun && status.state === "synced");
  })();
  try {
    await running;
  } finally {
    running = null;
  }
}

/** Replace this device's data with the signed-in account's. */
export async function switchToCurrentAccount(): Promise<void> {
  const { user } = await call<{ user: SyncUser }>();
  if (running) await running;
  await resetForAccount(user.id);
  setStatus({ user });
  await syncNow();
  // Restores starter programs locally if the account had none
  hooks?.onRemoteChange(await loadAndSeedDatabase());
  await enqueueMissing();
  await syncNow();
}

export async function signOut(): Promise<void> {
  await syncNow();
  const { authClient } = await import("./auth-client");
  await authClient.signOut();
  setStatus({ state: "signed-out", user: null, message: null });
}

export function startSync(next: SyncHooks): () => void {
  hooks = next;
  const onVisible = () => {
    if (document.visibilityState === "visible" && status.state !== "signed-out") void syncNow();
  };
  const onOnline = () => void syncNow();
  const stopListening = onLocalChange(() => {
    if (status.state === "signed-out" || status.state === "other-account") return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void syncNow(), PUSH_DELAY_MS);
  });
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);
  void syncNow();

  return () => {
    hooks = null;
    stopListening();
    if (pushTimer) clearTimeout(pushTimer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
  };
}
