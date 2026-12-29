"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Cloud, CloudOff, LogOut, RefreshCw } from "lucide-react";
import {
  getSyncStatus,
  signOut,
  subscribeSyncStatus,
  switchToCurrentAccount,
  syncNow,
} from "@/lib/sync";

type Mode = "sign-in" | "sign-up" | "forgot";

const SUBMIT_LABEL: Record<Mode, string> = {
  "sign-in": "Sign In",
  "sign-up": "Create Account",
  forgot: "Email Me a Reset Link",
};

const inputClass =
  "w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2.5 text-sm text-[#f2f6f5] outline-none placeholder:text-[#56645f] focus:border-[#18b77a]";
const secondaryButton =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-2 text-xs font-medium text-[#cfdcd7] hover:border-[#18b77a] disabled:opacity-50";

export function CloudSyncPanel() {
  const status = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (!getSyncStatus().user) void syncNow(true);
  }, []);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { authClient } = await import("@/lib/auth-client");
      const address = email.trim();
      if (mode === "forgot") {
        const { error } = await authClient.requestPasswordReset({
          email: address,
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw new Error(error.message);
        setNotice({ text: "If that account exists, a reset link is on its way.", isError: false });
        return;
      }
      const { error } =
        mode === "sign-up"
          ? await authClient.signUp.email({
              email: address,
              password,
              name: address.split("@")[0],
            })
          : await authClient.signIn.email({ email: address, password });
      if (error) throw new Error(error.message);
      setPassword("");
      setMode("sign-in");
      await syncNow(true);
      if (getSyncStatus().state === "signed-out") {
        setNotice({ text: "Check your email to verify your account, then sign in.", isError: false });
      }
    });
  };

  const handleSwitchAccount = () => {
    if (
      !window.confirm(
        "Replace the data on this device with this account's data? Anything not yet synced to the previous account will be lost."
      )
    ) {
      return;
    }
    void run(switchToCurrentAccount);
  };

  const { state, user, lastSyncedAt } = status;
  const syncing = state === "syncing";
  const showForm = state === "signed-out";

  const summary = {
    checking: "Checking…",
    "signed-out": "Sign in to back up and sync across devices. Workouts on this device are kept.",
    syncing: "Syncing…",
    synced: lastSyncedAt
      ? `Synced at ${new Date(lastSyncedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`
      : "Synced",
    offline: "Offline. Changes are saved here and will sync later.",
    error: "Sync failed. Changes are safe on this device.",
    "other-account": "This device holds another account's data, so syncing is paused.",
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

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-3 space-y-2">
          <input
            type="email"
            required
            autoComplete="email"
            aria-label="Email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
          {mode !== "forgot" && (
            <input
              type="password"
              required
              minLength={8}
              autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
              aria-label="Password"
              placeholder="Password (8+ characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
            />
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b] disabled:opacity-50"
          >
            {busy ? "Please wait…" : SUBMIT_LABEL[mode]}
          </button>
          <div className="flex justify-between text-[11px] font-medium text-[#4ad29d]">
            <button
              type="button"
              onClick={() => {
                setMode(mode === "sign-in" ? "sign-up" : "sign-in");
                setNotice(null);
              }}
              className="py-1 hover:underline"
            >
              {mode === "sign-in" ? "Create an account" : "Back to sign in"}
            </button>
            {mode === "sign-in" && (
              <button
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setNotice(null);
                }}
                className="py-1 hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
        </form>
      )}

      {!showForm && state !== "checking" && state !== "unavailable" && (
        <div className="mt-3 flex gap-2">
          {state === "other-account" ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchAccount}
              className={`${secondaryButton} flex-1`}
            >
              Use this account here
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || syncing}
              onClick={() => void syncNow(!user)}
              className={`${secondaryButton} flex-1`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sync Now
            </button>
          )}
          {(user || state === "other-account") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(signOut)}
              className={`${secondaryButton} flex-1`}
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          )}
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
