"use client";

import { useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Play,
  Trash2,
  Upload,
} from "lucide-react";
import type { BackupPayload, ProgramCycle, Unit, WorkoutSession } from "@/lib/types";
import { TECHNIQUE_META } from "@/lib/types";
import { cardioMinutes, EFFORT_META } from "@/lib/cardio";
import { isValidBackup } from "@/lib/validate";
import {
  calcSessionSetStats,
  calcSessionVolume,
  convertWeightText,
  formatDateFull,
  formatDuration,
} from "@/lib/utils";

import { CloudSyncPanel } from "./CloudSyncPanel";

interface HistoryViewProps {
  sessions: WorkoutSession[];
  cycles: ProgramCycle[];
  unit: Unit;
  onResumeSession: (session: WorkoutSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onExportBackup: () => Promise<BackupPayload>;
  onImportBackup: (payload: BackupPayload) => Promise<void>;
}

export function HistoryView({
  sessions,
  cycles,
  unit,
  onResumeSession,
  onDeleteSession,
  onExportBackup,
  onImportBackup,
}: HistoryViewProps) {
  const [cycleFilter, setCycleFilter] = useState<string>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [backupStatus, setBackupStatus] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return sessions
      .filter((s) => (cycleFilter === "all" ? true : s.cycleId === cycleFilter))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }, [sessions, cycleFilter]);

  const handleExport = async () => {
    let data: BackupPayload;
    try {
      data = await onExportBackup();
    } catch {
      setBackupStatus("Export failed — could not read local storage.");
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `art-workout-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setBackupStatus("Backup exported cleanly.");
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidBackup(parsed)) throw new Error("Invalid backup file format.");
      if (
        !window.confirm(
          `Replace everything on this device with this backup (${parsed.sessions.length} workout logs)?`
        )
      ) {
        return;
      }
      await onImportBackup(parsed);
      setBackupStatus("Backup restored to IndexedDB.");
    } catch {
      setBackupStatus("Could not import file. Make sure it is a valid ART backup JSON.");
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Backup Bar */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCycleFilter("all")}
            className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              cycleFilter === "all"
                ? "border-[#18b77a] bg-[#0f2920] text-[#4ad29d]"
                : "border-[#25302d] bg-[#141a19] text-[#8c9a95]"
            }`}
          >
            All Cycles ({sessions.length})
          </button>
          {cycles.map((c) => {
            const count = sessions.filter((s) => s.cycleId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCycleFilter(c.id)}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  cycleFilter === c.id
                    ? "border-[#18b77a] bg-[#0f2920] text-[#4ad29d]"
                    : "border-[#25302d] bg-[#141a19] text-[#8c9a95]"
                }`}
              >
                Cycle #{c.cycleNumber} ({count})
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center gap-2 border-t border-[#1e2724] pt-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-2 text-xs font-medium text-[#cfdcd7] hover:border-[#18b77a]"
          >
            <Download className="h-3.5 w-3.5 text-[#18b77a]" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-2 text-xs font-medium text-[#cfdcd7] hover:border-[#18b77a]"
          >
            <Upload className="h-3.5 w-3.5 text-[#18b77a]" />
            Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
        {backupStatus && (
          <p className="mt-2 text-center text-[11px] text-[#4ad29d]">{backupStatus}</p>
        )}
      </section>

      <CloudSyncPanel />

      {/* Session List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#26322f] bg-[#101514] px-4 py-12 text-center">
          <p className="text-sm font-semibold text-[#cbd6d2]">No workout logs yet</p>
          <p className="mt-1 text-xs text-[#7c8c86]">
            Log sets in the Workout tab and tap Finish & Save to build your history.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((s) => {
            const expanded = expandedId === s.id;
            const stats = calcSessionSetStats(s);
            const vol = Math.round(calcSessionVolume(s, unit));
            const cycle = cycles.find((c) => c.id === s.cycleId);
            return (
              <article
                key={s.id}
                className="overflow-hidden rounded-2xl border border-[#202927] bg-[#101514]"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : s.id)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[#f2f6f5]">
                        {s.dayName}
                      </span>
                      <span className="rounded-md border border-[#25312e] bg-[#151c1a] px-1.5 py-0.5 text-[10px] font-semibold text-[#9eb0aa]">
                        W{s.week}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          s.status === "completed"
                            ? "bg-[#122b22] text-[#4ad29d]"
                            : "bg-[#261f12] text-[#eab459]"
                        }`}
                      >
                        {s.status === "completed" ? "Saved" : "In Progress"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#8c9a95]">
                      {s.programName}
                      {cycle ? ` · Cycle #${cycle.cycleNumber}` : ""}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#7c8c86]">
                      <span>{formatDateFull(s.completedAt ?? s.startedAt)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(s.startedAt, s.completedAt)}
                      </span>
                      <span className="font-semibold text-[#4ad29d]">
                        {stats.completed}/{stats.total} sets · {vol.toLocaleString()} {unit}
                      </span>
                      {cardioMinutes(s) > 0 && <span>{cardioMinutes(s)} min cardio</span>}
                    </div>
                  </div>
                  <div className="mt-1 text-[#7c8c86]">
                    {expanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="border-t border-[#1e2724] bg-[#0c1110] px-4 py-3 space-y-3">
                    {s.exercises.map((ex) => {
                      const doneSets = ex.sets.filter((st) => st.completed);
                      if (doneSets.length === 0) return null;
                      return (
                        <div key={ex.exerciseId}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#e6eeeb]">
                              {ex.name}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase ${TECHNIQUE_META[ex.technique].badgeClass}`}
                            >
                              {TECHNIQUE_META[ex.technique].shortLabel}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {doneSets.map((st) => (
                              <span
                                key={st.id}
                                className="rounded-lg border border-[#222d2a] bg-[#131918] px-2 py-1 font-mono text-[11px] text-[#cbd6d2]"
                              >
                                <strong className="text-[#4ad29d]">{st.label}:</strong>{" "}
                                {convertWeightText(st.weight, s.unit ?? unit, unit) || "0"} {unit} × {st.reps || "0"}
                                {st.rir ? ` @${st.rir}` : ""}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}

                    {s.cardio?.completed && (
                      <p className="text-xs text-[#cbd6d2]">
                        <strong className="text-[#4ad29d]">Cardio:</strong> {s.cardio.type},{" "}
                        {s.cardio.minutes} min ({EFFORT_META[s.cardio.effort].label.toLowerCase()})
                      </p>
                    )}

                    {s.notes && (
                      <p className="rounded-lg border border-[#202927] bg-[#121716] px-2.5 py-2 text-[11px] italic text-[#9eb0aa]">
                        “{s.notes}”
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onResumeSession(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#245946] bg-[#10271e] px-2.5 py-1.5 text-xs font-semibold text-[#4ad29d] hover:bg-[#143327]"
                      >
                        <Play className="h-3 w-3" />
                        Open Session
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSession(s.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#3d2528] bg-[#1f1315] px-2.5 py-1.5 text-xs font-medium text-[#e0818b] hover:bg-[#2a181b]"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
