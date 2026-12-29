"use client";

import { useState, useSyncExternalStore } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { deleteAccount, getSyncStatus, signOut, subscribeSyncStatus, syncNow } from "@/lib/sync";

const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-2 text-xs font-medium text-[#cfdcd7] hover:border-[#18b77a] disabled:opacity-50";

export function CloudSyncPanel() {
  const status = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      setNotice({
        text: err instanceof Error && err.message ? err.message : "Something went wrong.",
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const { state, user, lastSyncedAt } = status;
  const syncing = state === "syncing";

  const summary = {
    checking: "Checking…",
    "signed-out": "Signed out.",
    syncing: "Syncing…",
    synced: lastSyncedAt
      ? `Synced at ${new Date(lastSyncedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
      : "Synced",
    offline: "Offline. Changes are saved here and will sync later.",
    error: "Sync failed. Changes are safe on this device.",
    "other-account": "Syncing is paused.",
    unavailable: "Cloud sync isn't available. Workouts are saved on this device.",
  }[state];

  return (
    <section className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
      <div className="flex items-start gap-2.5">
        {state === "offline" || state === "unavailable" || state === "error" ? (
          <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#eab459]" />
        ) : (
          <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[#18b77a]" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-[#f2f6f5]">Cloud Sync</h3>
          {user && <p className="truncate text-xs text-[#cbd6d2]">{user.email}</p>}
          <p className="mt-0.5 text-[11px] text-[#8c9a95]" role="status">
            {summary}
            {status.message ? ` ${status.message}` : ""}
          </p>
        </div>
      </div>

      {state !== "checking" && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={busy || syncing}
            onClick={() => void syncNow(!user)}
            className={`${secondaryButton} flex-1`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            Sync Now
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(signOut)}
            className={`${secondaryButton} flex-1`}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      )}

      {user && !deleting && (
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="mt-2 py-1 text-[11px] text-[#8c9a95] underline hover:text-[#f0838d]"
        >
          Delete my account
        </button>
      )}
      {user && deleting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => deleteAccount(password));
          }}
          className="mt-3 space-y-2.5 rounded-xl border border-[#52292f] bg-[#181011] p-3"
        >
          <p className="text-xs text-[#f5b4ba]">
            This permanently deletes your account, workouts, programs and measurements, here and in
            the cloud. It can&apos;t be undone. Use Export JSON above first if you want a copy.
          </p>
          <input
            type="password"
            required
            autoComplete="current-password"
            aria-label="Your password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-xl border border-[#52292f] bg-[#141b19] px-3 py-2.5 text-sm text-[#f2f6f5] outline-none focus:border-[#f0838d]"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setDeleting(false);
                setPassword("");
                setNotice(null);
              }}
              className={`${secondaryButton} flex-1`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !password}
              className="flex-1 rounded-lg bg-[#c2414d] px-2.5 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {busy ? "Deleting…" : "Delete Everything"}
            </button>
          </div>
        </form>
      )}

      {notice && (
        <p
          role="alert"
          className={`mt-2 text-[11px] ${notice.isError ? "text-[#f0838d]" : "text-[#4ad29d]"}`}
        >
          {notice.text}
        </p>
      )}
    </section>
  );
}
