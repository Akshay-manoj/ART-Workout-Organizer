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
  wipeDevice,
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
  /** Whether this device's workouts may be shown. Remembered, so it holds while offline. */
  signedIn: boolean;
  user: SyncUser | null;
  lastSyncedAt: number | null;
  message: string | null;
  rejectedCount: number;
}

interface SyncHooks {
  /** Write any debounced edits so they are included in the upload. */
  flushLocal: () => Promise<void>;
  onRemoteChange: (state: HydratedState) => void;
  /** Another account took over this device: drop everything held in memory. */
  onAccountSwitch: (state: HydratedState) => void;
}

/** Stay well under the 4.5 MB request limit on Vercel. */
const MAX_BATCH_CHARS = 1_000_000;
const PUSH_DELAY_MS = 4_000;

const SIGNED_IN_KEY = "art-workout-signed-in";

function readSignedIn(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(SIGNED_IN_KEY) === "1";
  } catch {
    return false;
  }
}

let status: SyncStatus = {
  state: "checking",
  signedIn: readSignedIn(),
  user: null,
  lastSyncedAt: null,
  message: null,
  rejectedCount: 0,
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

function setSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) window.localStorage.setItem(SIGNED_IN_KEY, "1");
    else window.localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    // Storage blocked: sign-in then lasts until the page is closed
  }
  if (status.signedIn !== signedIn) setStatus({ signedIn });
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
  const rejected = new Set<string>();
  for (;;) {
    const meta = await getSyncMeta();
    if (meta?.userId !== userId) throw new Error("Account changed during sync.");
    const changes = await readOutbox(MAX_CHANGES, MAX_BATCH_CHARS, rejected);
    const response = await call<SyncResponse>({ userId, cursor: meta.cursor, changes });
    if (!response.rejectedRecords && response.rejected > 0) {
      throw new Error("Update the app before retrying this upload.");
    }
    for (const record of response.rejectedRecords ?? []) {
      rejected.add(`${record.kind}:${record.id}`);
    }
    if (await applySync(userId, changes, response, rejected)) changed = true;
    if (changes.length === 0 && !response.hasMore) return { changed, rejected: rejected.size };
  }
}

async function runSync(identify: boolean): Promise<void> {
  let user = status.user;
  try {
    const meta = await getSyncMeta();
    setStatus({ state: user ? "syncing" : "checking", message: null });
    if (!user || identify) {
      user = (await call<{ user: SyncUser }>()).user;
      setStatus({ user });
    }
    if (!canSync()) {
      setSignedIn(true);
      setStatus({ state: "unavailable", message: "This browser is blocking app storage." });
      return;
    }
    if (meta && meta.userId !== user.id) {
      setSignedIn(false);
      setStatus({ state: "other-account", rejectedCount: 0 });
      return;
    }
    setStatus({ state: "syncing" });
    if (meta) setSignedIn(true);
    await hooks?.flushLocal();
    if (!meta) await linkAccount(user.id);
    const { changed, rejected } = await exchange(user.id);
    if (changed) hooks?.onRemoteChange(await loadAndSeedDatabase());
    // On a first sign-in, open the app only now so it starts with the account's workouts
    setSignedIn(true);
    setStatus({
      state: rejected > 0 ? "error" : "synced",
      rejectedCount: rejected,
      ...(rejected === 0 ? { lastSyncedAt: Date.now() } : {}),
      message: rejected > 0 ? `${rejected} item(s) could not be uploaded.` : null,
    });
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) {
      setSignedIn(false);
      setStatus({ state: "signed-out", user: null, rejectedCount: 0 });
      return;
    }
    if (err instanceof HttpError && err.status === 409) {
      // Another tab signed in to a different account
      setSignedIn(false);
      setStatus({ state: "other-account", rejectedCount: 0, user: null });
      return;
    }
    // Signed in, but the first sync failed: let them in and retry later
    if (user && (await getSyncMeta().catch(() => null))?.userId === user.id) setSignedIn(true);

    if (err instanceof HttpError && err.status === 503 && !status.user) {
      setStatus({ state: "unavailable", message: err.message });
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
  await hooks?.flushLocal(); // so no late save lands in the new account
  await resetForAccount(user.id);
  // Clear the previous account's workouts from memory before the app unlocks
  hooks?.onAccountSwitch(await loadAndSeedDatabase());
  setStatus({ user });
  await syncNow();
  // Upload starter programs if the account had none
  await enqueueMissing();
  await syncNow();
}

export async function signOut(): Promise<void> {
  await syncNow();
  const { authClient } = await import("./auth-client");
  const { error } = await authClient.signOut();
  if (error) throw new Error(error.message || "Could not sign out. Check your connection.");
  setSignedIn(false);
  setStatus({ state: "signed-out", user: null, rejectedCount: 0, message: null });
}

/** Permanently delete the account, its synced data and this device's copy. */
export async function deleteAccount(password: string): Promise<void> {
  if (running) await running;
  let response: Response;
  try {
    response = await fetch("/api/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
  } catch {
    throw new Error("Connect to the internet to delete your account.");
  }
  if (!response.ok) {
    const json = await response.json().catch(() => null);
    throw new Error(json?.error ?? "Could not delete the account.");
  }
  if (pushTimer) clearTimeout(pushTimer);
  if (running) await running;
  await hooks?.flushLocal(); // so no late save survives the wipe
  await wipeDevice();
  hooks?.onAccountSwitch(await loadAndSeedDatabase());
  setSignedIn(false);
  setStatus({ state: "signed-out", user: null, rejectedCount: 0, lastSyncedAt: null, message: null });
}

export function startSync(next: SyncHooks): () => void {
  hooks = next;
  const onVisible = () => {
    if (document.visibilityState === "visible" && status.state !== "signed-out") void syncNow();
  };
  const onOnline = () => void syncNow(!status.user);
  const stopListening = onLocalChange(() => {
    if (status.state === "signed-out" || status.state === "other-account") return;
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void syncNow(), PUSH_DELAY_MS);
  });
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("online", onOnline);
  void syncNow(true);

  return () => {
    hooks = null;
    stopListening();
    if (pushTimer) clearTimeout(pushTimer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("online", onOnline);
  };
}
