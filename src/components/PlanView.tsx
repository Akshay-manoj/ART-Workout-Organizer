"use client";

import { useState } from "react";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Copy,
  Edit3,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
} from "lucide-react";
import type {
  BlockNumber,
  PlanBlockSlot,
  ProgramCycle,
  WeekNumber,
  WorkoutProgram,
  WorkoutSession,
} from "@/lib/types";
import { TECHNIQUE_META } from "@/lib/types";
import { EFFORT_META } from "@/lib/cardio";
import {
  calcDayPlannedSets,
  formatDateShort,
  getCycleBlockNumber,
  getCycleProgress,
} from "@/lib/utils";

interface PlanViewProps {
  programs: WorkoutProgram[];
  planSlots: PlanBlockSlot[];
  activeCycle: ProgramCycle;
  cycles: ProgramCycle[];
  sessions: WorkoutSession[];
  onCreateProgram: () => void;
  onEditProgram: (program: WorkoutProgram) => void;
  onDuplicateProgram: (program: WorkoutProgram) => void;
  onDeleteProgram: (programId: string) => void;
  onUpdateSlotProgram: (blockNumber: BlockNumber, programId: string) => void;
  onSwitchProgramCycle: (nextProgramId: string, nextBlockNumber: BlockNumber) => void;
}

export function PlanView({
  programs,
  planSlots,
  activeCycle,
  cycles,
  sessions,
  onCreateProgram,
  onEditProgram,
  onDuplicateProgram,
  onDeleteProgram,
  onUpdateSlotProgram,
  onSwitchProgramCycle,
}: PlanViewProps) {
  const [switchModalTarget, setSwitchModalTarget] = useState<WorkoutProgram | null>(null);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);

  const activeBlockNumber = getCycleBlockNumber(activeCycle);
  const nextBlockNumber = (
    activeBlockNumber < 5 ? activeBlockNumber + 1 : 1
  ) as BlockNumber;
  const nextSlot = planSlots.find((s) => s.blockNumber === nextBlockNumber);
  const nextScheduledProgram =
    programs.find((p) => p.id === nextSlot?.programId) ?? programs[0];

  const activeProgram =
    programs.find((p) => p.id === activeCycle.programId) ?? programs[0];
  const progress = getCycleProgress(activeCycle, activeProgram, sessions);

  // Total completed weeks across the 20-week plan
  const completedBlocksCount = Math.min(4, Math.max(0, activeBlockNumber - 1));
  const totalWeeksCompleted = Math.min(
    20,
    completedBlocksCount * 4 + progress.completedWeeks.length
  );
  const totalPct = Math.round((totalWeeksCompleted / 20) * 100);

  const handleRequestSwitch = (program: WorkoutProgram) => {
    if (!progress.canSwitchProgram) {
      const remainingWeeks = 4 - progress.completedWeeks.length;
      setLockedMessage(
        `Block ${activeBlockNumber} (Weeks ${(activeBlockNumber - 1) * 4 + 1}–${activeBlockNumber * 4}) is locked for 4 weeks. Finish every training day in ${remainingWeeks} more week${remainingWeeks === 1 ? "" : "s"} (or reach day 28) to unlock switching to Block ${nextBlockNumber}.`
      );
      return;
    }
    setLockedMessage(null);
    setSwitchModalTarget(program);
  };

  return (
    <div className="space-y-4">
      {/* 20-Week Roadmap Card */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#18b77a]" />
              <h2 className="text-sm font-bold text-[#f2f6f5]">
                20-Week Plan · 5 × 4-Week Blocks
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#8c9a95]">
              Program automatically rotates every 4 weeks while preserving all logged results.
            </p>
          </div>
          <span className="shrink-0 rounded-lg border border-[#1d4e3c] bg-[#102920] px-2.5 py-1 text-[11px] font-bold text-[#3fd298]">
            {totalWeeksCompleted}/20 wk
          </span>
        </div>

        {/* 20-Week Progress Bar */}
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#1a2421]">
            <div
              className="h-full rounded-full bg-[#18b77a] transition-all duration-300"
              style={{ width: `${Math.max(2, totalPct)}%` }}
            />
          </div>
          <span className="shrink-0 text-[11px] font-semibold tabular-nums text-[#9eb0aa]">
            {totalPct}%
          </span>
        </div>

        {/* 5 Block Roadmap Timeline */}
        <div className="mt-4 space-y-2">
          {planSlots.map((slot) => {
            const slotProgram =
              programs.find((p) => p.id === slot.programId) ?? programs[0];
            const isCurrent = slot.blockNumber === activeBlockNumber;
            const isPast = slot.blockNumber < activeBlockNumber;
            const isNext = slot.blockNumber === activeBlockNumber + 1;

            return (
              <div
                key={slot.blockNumber}
                className={`rounded-xl border p-3 transition ${
                  isCurrent
                    ? "border-[#18b77a] bg-[#0f241c]"
                    : isPast
                    ? "border-[#214538] bg-[#101916]"
                    : "border-[#232e2b] bg-[#131918]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          isCurrent
                            ? "bg-[#18b77a] text-[#051a11]"
                            : isPast
                            ? "bg-[#1a3a2e] text-[#4ad29d]"
                            : "bg-[#1d2624] text-[#8c9a95]"
                        }`}
                      >
                        W{slot.startWeek}–{slot.endWeek}
                      </span>
                      <span className="text-xs font-bold text-[#f2f6f5]">
                        {slot.title}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-semibold text-[#4ad29d]">
                          • Active
                        </span>
                      )}
                      {isPast && (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#1ed08b]" />
                      )}
                      {isNext && (
                        <span className="text-[10px] font-semibold text-[#eab459]">
                          • Up Next
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#8c9a95]">{slot.focus}</p>
                  </div>

                  {!isPast && !isCurrent ? (
                    <select
                      aria-label={`Select program for ${slot.title}`}
                      value={slotProgram?.id ?? ""}
                      onChange={(e) =>
                        onUpdateSlotProgram(slot.blockNumber, e.target.value)
                      }
                      className="max-w-[145px] shrink-0 rounded-lg border border-[#2a3633] bg-[#161e1c] px-2 py-1 text-[11px] font-semibold text-[#d8e3df] outline-none focus:border-[#18b77a]"
                    >
                      {programs.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#111615]">
                          {p.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="shrink-0 rounded-lg border border-[#23322d] bg-[#141c1a] px-2 py-1 text-[10px] font-semibold text-[#cbe0d7]">
                      {/* Past blocks show what was actually run, even if since deleted */}
                      {(isPast
                        ? cycles.find((c) => getCycleBlockNumber(c) === slot.blockNumber)?.programName
                        : activeProgram?.name) ?? slotProgram?.name}
                    </span>
                  )}
                </div>

                {/* Current Block W1–W4 Completion Chips */}
                {isCurrent && (
                  <div className="mt-3 border-t border-[#1e3d31] pt-2.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      {([1, 2, 3, 4] as WeekNumber[]).map((w) => {
                        const gw = slot.startWeek + w - 1;
                        const done = progress.completedWeeks.includes(w);
                        const phase = activeProgram?.weekPhases.find((p) => p.week === w);
                        return (
                          <div
                            key={w}
                            className={`rounded-lg border px-1.5 py-1.5 text-center ${
                              done
                                ? "border-[#1f5c45] bg-[#123326]"
                                : "border-[#23352f] bg-[#0e1714]"
                            }`}
                          >
                            <div className="flex items-center justify-center gap-1">
                              <span
                                className={`text-[11px] font-bold ${
                                  done ? "text-[#4ad29d]" : "text-[#a5b4ae]"
                                }`}
                              >
                                W{gw}
                              </span>
                              {done && (
                                <CheckCircle2 className="h-2.5 w-2.5 text-[#1ed08b]" />
                              )}
                            </div>
                            <p className="truncate text-[9px] text-[#7c8c86]">
                              {phase?.rirTarget ?? ""}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 text-[#8ca39a]">
                        {progress.canSwitchProgram ? (
                          <>
                            <Unlock className="h-3.5 w-3.5 text-[#4ad29d]" />
                            <span className="text-[#4ad29d] font-semibold">
                              Switch unlocked!
                            </span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5 text-[#eab459]" />
                            <span>
                              Day {progress.daysElapsed + 1}/28 · {progress.completedWeeks.length}/4 wk done
                            </span>
                          </>
                        )}
                      </span>

                      {progress.canSwitchProgram && nextScheduledProgram && (
                        <button
                          type="button"
                          onClick={() => setSwitchModalTarget(nextScheduledProgram)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#18b77a] px-2.5 py-1.5 text-xs font-bold text-[#051a11] hover:bg-[#1ed08b]"
                        >
                          {activeBlockNumber < 5
                            ? `Start Block ${nextBlockNumber}`
                            : "Restart 20-Wk Plan"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {lockedMessage && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#4d3d20] bg-[#1e180f] px-3 py-2 text-xs text-[#eab459]">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{lockedMessage}</span>
          </div>
        )}
      </section>

      {/* Active Program Breakdown */}
      {activeProgram && (
        <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#4ad29d]">
                Block {activeBlockNumber} Program
              </span>
              <h3 className="text-base font-bold text-[#f2f6f5]">
                {activeProgram.name}
              </h3>
              <p className="mt-0.5 text-xs text-[#8c9a95]">
                {activeProgram.description}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEditProgram(activeProgram)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2a3633] bg-[#161e1c] px-2.5 py-1.5 text-xs font-medium text-[#d1ddd8] hover:border-[#18b77a] hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>
          </div>

          <div className="mt-3 space-y-2">
            {activeProgram.days.map((day) => {
              const uniqueTechniques = Array.from(
                new Set(day.groups.map((g) => g.technique))
              );
              return (
                <div
                  key={day.id}
                  className="rounded-xl border border-[#212b28] bg-[#131918] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold text-[#f2f6f5]">
                        {day.name}
                      </span>
                      {day.focus && (
                        <span className="ml-2 text-[11px] text-[#7c8c86]">
                          {day.focus}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-[#9eb0aa]">
                      {calcDayPlannedSets(day)} sets
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {uniqueTechniques.map((t) => (
                      <span
                        key={t}
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${TECHNIQUE_META[t].badgeClass}`}
                      >
                        {TECHNIQUE_META[t].shortLabel}
                      </span>
                    ))}
                  </div>
                  {day.cardio && (
                    <p className="mt-1.5 text-[11px] text-[#9eb0aa]">
                      Cardio: {day.cardio.type}, {day.cardio.minutes} min (
                      {EFFORT_META[day.cardio.effort].label.toLowerCase()})
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Program Library */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-sm font-bold text-[#f2f6f5]">
            4-Week Block Library ({programs.length})
          </h3>
          <button
            type="button"
            onClick={onCreateProgram}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#18b77a] px-3 py-1.5 text-xs font-bold text-[#051a11] transition hover:bg-[#1ed08b]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Block
          </button>
        </div>

        {programs.map((program) => {
          const isCurrent = program.id === activeCycle.programId;
          return (
            <div
              key={program.id}
              className={`rounded-2xl border p-4 ${
                isCurrent
                  ? "border-[#1f5c45] bg-[#0f1c18]"
                  : "border-[#202927] bg-[#101514]"
              }`}
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-sm font-bold text-[#f2f6f5]">{program.name}</h4>
                  {isCurrent && (
                    <span className="rounded-md bg-[#18b77a]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#4ad29d]">
                      Active Block {activeBlockNumber}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs text-[#8c9a95]">
                  {program.description}
                </p>
                <p className="mt-1.5 text-[11px] text-[#7c8c86]">
                  {program.days.length} days ({program.days.map((d) => d.name).join(", ")})
                </p>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onEditProgram(program)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-1.5 text-xs font-medium text-[#cbd6d2] hover:text-white"
                >
                  <Edit3 className="h-3 w-3" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateProgram(program)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#283430] bg-[#151c1a] px-2.5 py-1.5 text-xs font-medium text-[#cbd6d2] hover:text-white"
                >
                  <Copy className="h-3 w-3" />
                  Duplicate
                </button>
                {!isCurrent && programs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteProgram(program.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#3d2528] bg-[#1d1214] px-2.5 py-1.5 text-xs font-medium text-[#e0818b] hover:bg-[#28171a]"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleRequestSwitch(program)}
                  className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    progress.canSwitchProgram
                      ? "bg-[#18b77a] text-[#051a11] hover:bg-[#1ed08b]"
                      : "border border-[#2b3734] bg-[#141a19] text-[#7c8c86]"
                  }`}
                >
                  {progress.canSwitchProgram ? (
                    <>
                      <RefreshCw className="h-3 w-3" />
                      Switch to Block {nextBlockNumber}
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" />
                      {isCurrent ? "In Progress" : "4-Wk Locked"}
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </section>

      {/* Archived 4-Week Blocks */}
      {cycles.filter((c) => c.status === "completed").length > 0 && (
        <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#7c8c86]">
            Completed Blocks
          </h3>
          <div className="mt-2.5 space-y-2">
            {cycles
              .filter((c) => c.status === "completed")
              .map((c) => {
                const count = sessions.filter(
                  (s) => s.cycleId === c.id && s.status === "completed"
                ).length;
                const bNum = getCycleBlockNumber(c);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-xl border border-[#202927] bg-[#131918] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-[#e6eeeb]">
                        Block {bNum} (W{(bNum - 1) * 4 + 1}–{bNum * 4}) · {c.programName}
                      </span>
                      <p className="text-[11px] text-[#7c8c86]">
                        {formatDateShort(c.startDate)} –{" "}
                        {c.endDate ? formatDateShort(c.endDate) : "Done"}
                      </p>
                    </div>
                    <span className="font-semibold text-[#4ad29d]">{count} logs</span>
                  </div>
                );
              })}
          </div>
        </section>
      )}

      {/* Switch Block Confirmation Modal */}
      {switchModalTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-[#283430] bg-[#101514] p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-[#f2f6f5]">
              Launch Block {nextBlockNumber} (Weeks {(nextBlockNumber - 1) * 4 + 1}–
              {nextBlockNumber * 4})
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#8c9a95]">
              Block {activeBlockNumber} ({activeCycle.programName}) will be archived with
              all logged sessions intact. Confirm the program for your next 4-week block:
            </p>
            <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
              {programs.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSwitchModalTarget(p)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${
                    switchModalTarget.id === p.id
                      ? "border-[#18b77a] bg-[#0f2920] text-[#4ad29d]"
                      : "border-[#25302d] bg-[#141a19] text-[#d3dfda]"
                  }`}
                >
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-[11px] text-[#7c8c86]">{p.days.length}d</span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setSwitchModalTarget(null)}
                className="flex-1 rounded-xl border border-[#2a3633] bg-[#151c1a] py-2.5 text-sm font-semibold text-[#c5d2cd]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSwitchProgramCycle(switchModalTarget.id, nextBlockNumber);
                  setSwitchModalTarget(null);
                }}
                className="flex-1 rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b]"
              >
                Start Weeks {(nextBlockNumber - 1) * 4 + 1}–{nextBlockNumber * 4}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
