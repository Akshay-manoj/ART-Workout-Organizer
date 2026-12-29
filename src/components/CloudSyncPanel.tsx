"use client";

import { useState, useSyncExternalStore } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import { getSyncStatus, signOut, subscribeSyncStatus, syncNow } from "@/lib/sync";

const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-2 text-xs font-medium text-[#cfdcd7] hover:border-[#18b77a] disabled:opacity-50";

export function CloudSyncPanel() {
  const status = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);
  const [busy, setBusy] = useState(false);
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
