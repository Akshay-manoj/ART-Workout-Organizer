"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, WifiOff, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function PwaRegister() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const isOffline = useSyncExternalStore(
    subscribeOnline,
    () => !navigator.onLine,
    () => false
  );

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      if (process.env.NODE_ENV === "production") {
        navigator.serviceWorker.register("/sw.js").catch(() => {
          // Registration can fail in unsupported private contexts
        });
      } else {
        // Clean up any stale production service workers during local dev
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((reg) => reg.unregister().catch(() => undefined));
        });
      }
    }

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
      setShowBanner(true);
    };
    window.addEventListener("beforeinstallprompt", handlePrompt);

    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
    };
  }, []);

  const [showIosHelp, setShowIosHelp] = useState(false);
  useEffect(() => {
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone;
    if (isIos && !standalone) {
      const timer = window.setTimeout(() => setShowIosHelp(true), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const handleInstall = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === "accepted") {
      setShowBanner(false);
      setInstallEvent(null);
    }
  };

  return (
    <>
      {isOffline && (
        <div className="mb-3 flex items-center justify-center gap-2 rounded-xl border border-[#4d3d20] bg-[#1f1a10] px-3 py-2 text-xs font-medium text-[#eab459]">
          <WifiOff className="h-3.5 w-3.5" />
          <span>Offline. Cloud sync will resume when you reconnect.</span>
        </div>
      )}
      {showIosHelp && !installEvent && (
        <details className="mb-3 rounded-xl border border-[#102a20] p-2 text-xs text-[#cbd6d2]">
          <summary className="cursor-pointer">Install on iPhone or iPad</summary>
          <p className="mt-2">In Safari, tap Share, then Add to Home Screen.</p>
        </details>
      )}
      {showBanner && installEvent && (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-[#1f4d3d] bg-[#10241d] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5 text-xs text-[#d6ece2]">
            <Download className="h-4 w-4 shrink-0 text-[#18b77a]" />
            <span>Install ART Gym for instant offline access</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleInstall}
              className="rounded-lg bg-[#18b77a] px-2.5 py-1 text-xs font-semibold text-[#06140e] transition hover:bg-[#1ed08b]"
            >
              Install
            </button>
            <button
              type="button"
              aria-label="Dismiss install banner"
              onClick={() => setShowBanner(false)}
              className="rounded-lg p-1 text-[#7ea194] hover:text-[#f2f6f5]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
