"use client";

import Link from "next/link";

import { useState, useSyncExternalStore } from "react";
import { Dumbbell } from "lucide-react";
import {
  getSyncStatus,
  signOut,
  subscribeSyncStatus,
  switchToCurrentAccount,
  syncNow,
} from "@/lib/sync";
import { PwaRegister } from "./PwaRegister";

type Mode = "sign-in" | "sign-up" | "forgot";

const COPY: Record<Mode, { title: string; submit: string }> = {
  "sign-in": { title: "Sign in to your workouts", submit: "Sign In" },
  "sign-up": { title: "Create your account", submit: "Create Account" },
  forgot: { title: "Reset your password", submit: "Email Me a Reset Link" },
};

const inputClass =
  "w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2.5 text-sm text-[#f2f6f5] outline-none placeholder:text-[#56645f] focus:border-[#18b77a]";
const primaryButton =
  "w-full rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b] disabled:opacity-50";
const secondaryButton =
  "w-full rounded-xl border border-[#283430] bg-[#151c1a] py-2.5 text-sm font-medium text-[#cfdcd7] hover:border-[#18b77a] disabled:opacity-50";

/** Shown in place of the app until someone signs in. */
export function SignInGate() {
  const { state, user, message } = useSyncExternalStore(
    subscribeSyncStatus,
    getSyncStatus,
    getSyncStatus
  );
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);

  const changeMode = (next: Mode) => {
    setMode(next);
    setNotice(null);
  };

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
      await syncNow(true);
      if (getSyncStatus().state === "signed-out") {
        setNotice({ text: "Check your email to verify your account, then sign in.", isError: false });
        setMode("sign-in");
      }
    });
  };

  const handleSwitchAccount = () => {
    if (
      !window.confirm(
        "Replace the workouts on this device with this account's? Anything the previous account hasn't synced yet will be lost."
      )
    ) {
      return;
    }
    void run(switchToCurrentAccount);
  };

  let body: React.ReactNode;
  if (state === "other-account") {
    body = (
      <div className="space-y-2.5">
        <p className="text-sm text-[#cbd6d2]">
          {user ? `You're signed in as ${user.email}, but this` : "This"} device holds another
          account&apos;s workouts.
        </p>
        <button type="button" disabled={busy} onClick={handleSwitchAccount} className={primaryButton}>
          {busy ? "Please wait…" : "Use this account here"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(signOut)}
          className={secondaryButton}
        >
          Sign Out
        </button>
      </div>
    );
  } else if (state === "signed-out" || (busy && !user)) {
    // Keep the form mounted while submitting so what was typed isn't lost on an error
    body = (
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <h2 className="text-sm font-bold text-[#f2f6f5]">{COPY[mode].title}</h2>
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
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? "Please wait…" : COPY[mode].submit}
        </button>
        <div className="flex justify-between text-xs font-medium text-[#4ad29d]">
          <button
            type="button"
            onClick={() => changeMode(mode === "sign-in" ? "sign-up" : "sign-in")}
            className="py-1 hover:underline"
          >
            {mode === "sign-in" ? "Create an account" : "Back to sign in"}
          </button>
          {mode === "sign-in" && (
            <button
              type="button"
              onClick={() => changeMode("forgot")}
              className="py-1 hover:underline"
            >
              Forgot password?
            </button>
          )}
        </div>
      </form>
    );
  } else if (state === "checking" || state === "syncing" || state === "synced") {
    body = (
      <p role="status" className="text-center text-sm text-[#8c9a95]">
        {user ? "Loading your workouts…" : "Checking sign-in…"}
      </p>
    );
  } else {
    body = (
      <div className="space-y-2.5">
        <p role="status" className="text-sm text-[#cbd6d2]">
          {state === "offline"
            ? "You're offline. Connect to the internet to sign in."
            : `Sign-in isn't available right now. ${message ?? ""}`}
        </p>
        <button type="button" onClick={() => void syncNow(true)} className={secondaryButton}>
          Try Again
        </button>
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-8">
      <PwaRegister />
      <div className="mb-5 flex flex-col items-center gap-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1d5440] bg-[#102a20] text-[#1ed08b]">
          <Dumbbell className="h-6 w-6 -rotate-45" />
        </div>
        <h1 className="text-lg font-bold text-[#f2f6f5]">ART Workout Organiser</h1>
        <p className="text-sm text-[#a8b8b3]">Plan your training, log workouts, and track progress. Sign in online first to use your workouts offline.</p>
      </div>
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        {body}
        {notice && (
          <p
            role="alert"
            className={`mt-2.5 text-xs ${notice.isError ? "text-[#f0838d]" : "text-[#4ad29d]"}`}
          >
            {notice.text}
          </p>
        )}
      </section>
      <Link href="/privacy" className="mt-3 block text-xs text-[#a8b8b3] underline">Privacy and workout data</Link>
    </main>
  );
}
