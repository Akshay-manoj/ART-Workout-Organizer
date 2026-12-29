import { useEffect } from "react";

/** Let the screen sleep again once a workout has been left alone this long. */
const IDLE_MS = 20 * 60_000;

/** Keep the screen on for a while after the given activity time. Null turns it off. */
export function useWakeLock(lastActivity: string | null): void {
  // Whole minutes, so typing doesn't re-request the lock on every keystroke
  const minute = lastActivity ? Math.floor(Date.parse(lastActivity) / 60_000) : null;

  useEffect(() => {
    if (minute === null || !("wakeLock" in navigator)) return;
    const endsAt = minute * 60_000 + IDLE_MS;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    const acquire = async () => {
      if (stopped || document.visibilityState !== "visible" || Date.now() >= endsAt) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stopped) await next.release();
        else lock = next;
      } catch {
        // Refused, for example in battery saver mode
      }
    };
    const stop = () => {
      stopped = true;
      lock?.release().catch(() => undefined);
      lock = null;
    };

    void acquire();
    // The browser drops the lock whenever the app is hidden
    document.addEventListener("visibilitychange", acquire);
    const timer = setTimeout(stop, Math.max(0, endsAt - Date.now()));
    return () => {
      document.removeEventListener("visibilitychange", acquire);
      clearTimeout(timer);
      stop();
    };
  }, [minute]);
}
