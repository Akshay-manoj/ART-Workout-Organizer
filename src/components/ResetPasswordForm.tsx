"use client";

import Link from "next/link";
import { useState } from "react";

export function ResetPasswordForm() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setError("This reset link is invalid or has expired. Request a new one from the app.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { authClient } = await import("@/lib/auth-client");
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw new Error(result.error.message);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#202927] bg-[#101514] p-5">
        <h1 className="text-base font-bold text-[#f2f6f5]">Choose a new password</h1>
        {done ? (
          <p className="mt-2 text-sm text-[#4ad29d]">Password updated. Sign in from the History tab.</p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-2.5">
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              aria-label="New password"
              placeholder="New password (8+ characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2.5 text-sm text-[#f2f6f5] outline-none focus:border-[#18b77a]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b] disabled:opacity-50"
            >
              {busy ? "Saving…" : "Save Password"}
            </button>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-2 text-xs text-[#f0838d]">
            {error}
          </p>
        )}
        <Link href="/" className="mt-4 inline-block text-xs font-medium text-[#4ad29d] hover:underline">
          Back to workouts
        </Link>
      </div>
    </main>
  );
}
