"use client";

import { Minus, Pause, Play, Plus, Timer, Volume2, VolumeX, X } from "lucide-react";
import { formatRestTime } from "@/lib/utils";

interface RestTimerDockProps {
  remaining: number;
  total: number;
  label: string;
  isRestPause: boolean;
  running: boolean;
  soundEnabled: boolean;
  onToggleRunning: () => void;
  onAdjust: (deltaSeconds: number) => void;
  onSkip: () => void;
  onToggleSound: () => void;
}

export function RestTimerDock({
  remaining,
  total,
  label,
  isRestPause,
  running,
  soundEnabled,
  onToggleRunning,
  onAdjust,
  onSkip,
  onToggleSound,
}: RestTimerDockProps) {
  const progress = total > 0 ? Math.min(100, Math.max(0, ((total - remaining) / total) * 100)) : 0;

  return (
    <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+0.75rem)] z-40 mx-auto max-w-lg px-3">
      <div
        className={`overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-md ${
          isRestPause
            ? "border-[#6b333b] bg-[#1b1113]/95"
            : "border-[#245946] bg-[#0e1513]/95"
        }`}
      >
        <div className="h-1 w-full bg-[#1a2421]">
          <div
            className={`h-full transition-all duration-300 ${
              isRestPause ? "bg-[#f0838d]" : "bg-[#18b77a]"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isRestPause
                  ? "bg-[#3b1f23] text-[#f0838d]"
                  : "bg-[#132c23] text-[#1ed08b]"
              }`}
            >
              <Timer className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-lg font-bold tracking-tight text-[#f2f6f5]">
                  {formatRestTime(remaining)}
                </span>
                <span
                  className={`truncate text-[11px] font-medium ${
                    isRestPause ? "text-[#f0838d]" : "text-[#4ad29d]"
                  }`}
                >
                  {isRestPause ? "Rest-Pause" : "Rest"}
                </span>
              </div>
              <p className="truncate text-[11px] text-[#8c9a95]">{label}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onAdjust(-15)}
              title="Subtract 15 seconds"
              className="flex h-8 items-center gap-0.5 rounded-lg border border-[#26322f] bg-[#161e1c] px-2 text-[11px] font-semibold text-[#c9d6d1] transition hover:border-[#364743] hover:text-white active:scale-95"
            >
              <Minus className="h-3 w-3" />
              15
            </button>
            <button
              type="button"
              onClick={() => onAdjust(15)}
              title="Add 15 seconds"
              className="flex h-8 items-center gap-0.5 rounded-lg border border-[#26322f] bg-[#161e1c] px-2 text-[11px] font-semibold text-[#c9d6d1] transition hover:border-[#364743] hover:text-white active:scale-95"
            >
              <Plus className="h-3 w-3" />
              15
            </button>
            <button
              type="button"
              onClick={onToggleRunning}
              aria-label={running ? "Pause timer" : "Resume timer"}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition active:scale-95 ${
                isRestPause
                  ? "bg-[#f0838d] text-[#210b0e] hover:bg-[#f59ea6]"
                  : "bg-[#18b77a] text-[#04140d] hover:bg-[#1ed08b]"
              }`}
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? "Mute chime" : "Enable chime"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26322f] bg-[#161e1c] text-[#8c9a95] transition hover:text-[#f2f6f5]"
            >
              {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip rest timer"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#26322f] bg-[#161e1c] text-[#8c9a95] transition hover:text-[#f2f6f5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
