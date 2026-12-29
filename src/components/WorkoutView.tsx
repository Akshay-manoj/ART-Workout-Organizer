"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Copy,
  Link2,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import type {
  ExercisePref,
  ExerciseSwap,
  ProgramCycle,
  SessionExerciseLog,
  SetEntry,
  Unit,
  WeekNumber,
  WorkoutDay,
  WorkoutProgram,
  WorkoutSession,
} from "@/lib/types";
import { TECHNIQUE_META } from "@/lib/types";
import {
  beatsRecord,
  bestE1RMBefore,
  detectStall,
  isBodyweightExercise,
  setE1RM,
  suggestLoad,
} from "@/lib/progression";
import {
  calcSessionSetStats,
  calcSessionVolume,
  formatDateShort,
  formatRestTime,
  getCycleBlockNumber,
  getGlobalWeek,
  getPreviousPerformanceForExercise,
  getRirTarget,
  isEasyWeek,
  parseNum,
  roundToIncrement,
  sanitizeDecimal,
  uid,
} from "@/lib/utils";

import { localDate } from "@/lib/body";
import { moveSessionTo } from "@/lib/schedule";
import { DEFAULT_CARDIO, planCardio } from "@/lib/cardio";
import { CardioCard } from "./CardioCard";
import { ExerciseTools } from "./ExerciseTools";

interface WorkoutViewProps {
  program: WorkoutProgram;
  cycle: ProgramCycle;
  selectedWeek: WeekNumber;
  selectedDay: WorkoutDay;
  activeSession: WorkoutSession;
  allSessions: WorkoutSession[];
  unit: Unit;
  completedWeeks: WeekNumber[];
  onSelectWeek: (week: WeekNumber) => void;
  onSelectDay: (dayId: string) => void;
  onUpdateSession: (next: WorkoutSession) => void;
  onFinishSession: () => void;
  onStartFreshSession: () => void;
  onTriggerRest: (seconds: number, label: string, isRestPause: boolean) => void;
  /** Use a replacement every time this exercise comes up, or null to go back to the program's. */
  onRememberSwap: (exerciseId: string, swap: ExerciseSwap | null) => void;
  onNewRecord: (message: string) => void;
  exercisePrefs: Record<string, ExercisePref>;
  onChangePref: (exerciseName: string, pref: ExercisePref) => void;
}

/** What a set still needs from the user, shown under its row. */
interface SetPrompt {
  setId: string;
  kind: "weight" | "reps" | "rir";
}

const RIR_CHOICES = ["0", "1", "2", "3+"];

interface GroupedExerciseBlock {
  groupId: string;
  technique: SessionExerciseLog["technique"];
  groupTitle?: string;
  exercises: SessionExerciseLog[];
}

export function WorkoutView({
  program,
  cycle,
  selectedWeek,
  selectedDay,
  activeSession,
  allSessions,
  unit: displayUnit,
  completedWeeks,
  onSelectWeek,
  onSelectDay,
  onUpdateSession,
  onFinishSession,
  onStartFreshSession,
  onTriggerRest,
  onRememberSwap,
  onNewRecord,
  exercisePrefs,
  onChangePref,
}: WorkoutViewProps) {
  // Edit a log in the unit it was recorded in
  const unit = activeSession.unit ?? displayUnit;
  // A log opened from History may belong to an earlier block
  const isPastBlock = activeSession.cycleId !== cycle.id;

  const [swapTarget, setSwapTarget] = useState<SessionExerciseLog | null>(null);
  const [customSwapName, setCustomSwapName] = useState("");
  const [rememberSwap, setRememberSwap] = useState(true);
  const [prompt, setPrompt] = useState<SetPrompt | null>(null);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);

  const weekPhase =
    program.weekPhases.find((p) => p.week === selectedWeek) ?? program.weekPhases[0];
  const blockNumber = getCycleBlockNumber(cycle);
  const globalWeek = getGlobalWeek(blockNumber, selectedWeek);
  const blockStart = (blockNumber - 1) * 4 + 1;
  const blockEnd = blockStart + 3;

  const { completed: doneSets, total: totalSets } = useMemo(
    () => calcSessionSetStats(activeSession),
    [activeSession]
  );

  const progressPct = totalSets > 0 ? Math.min(100, (doneSets / totalSets) * 100) : 0;

  // Group exercises back into their technique blocks (normal/straight/drop/rest-pause/superset/giant)
  const blocks = useMemo<GroupedExerciseBlock[]>(() => {
    const out: GroupedExerciseBlock[] = [];
    const seen = new Map<string, GroupedExerciseBlock>();
    for (const ex of activeSession.exercises) {
      let block = seen.get(ex.groupId);
      if (!block) {
        block = {
          groupId: ex.groupId,
          technique: ex.technique,
          groupTitle: ex.groupTitle,
          exercises: [],
        };
        seen.set(ex.groupId, block);
        out.push(block);
      }
      block.exercises.push(ex);
    }
    return out;
  }, [activeSession.exercises]);

  const completedDaysForWeek = useMemo(() => {
    const map = new Set<string>();
    for (const s of allSessions) {
      if (s.cycleId === cycle.id && s.week === selectedWeek && s.status === "completed") {
        map.add(s.dayId);
      }
    }
    return map;
  }, [allSessions, cycle.id, selectedWeek]);

  const updateExerciseSet = (
    exerciseId: string,
    setId: string,
    patch: Partial<SetEntry>,
    options?: { startTimerOnComplete?: boolean; block?: GroupedExerciseBlock }
  ) => {
    const nextExercises = activeSession.exercises.map((ex) => {
      if (ex.exerciseId !== exerciseId) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
      };
    });

    const nextSession: WorkoutSession = {
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: nextExercises,
    };
    onUpdateSession(nextSession);

    if (options?.startTimerOnComplete && patch.completed) {
      const targetEx = nextExercises.find((e) => e.exerciseId === exerciseId);
      const targetSet = targetEx?.sets.find((s) => s.id === setId);
      if (!targetEx || !targetSet) return;

      // Smart rest timer rules per technique:
      if (targetEx.technique === "rest-pause") {
        const idx = targetEx.sets.findIndex((s) => s.id === setId);
        const nextSet = targetEx.sets[idx + 1];
        if (nextSet && nextSet.kind === "rest-pause") {
          onTriggerRest(
            targetEx.restPauseSeconds ?? 15,
            `${targetEx.name} · ${nextSet.label}`,
            true
          );
          return;
        }
        onTriggerRest(targetEx.restSeconds, `${targetEx.name} complete`, false);
        return;
      }

      if (targetEx.technique === "drop") {
        const idx = targetEx.sets.findIndex((s) => s.id === setId);
        const nextSet = targetEx.sets[idx + 1];
        if (nextSet && nextSet.kind === "drop") {
          // No rest between drops — go straight down!
          return;
        }
        onTriggerRest(targetEx.restSeconds, targetEx.name, false);
        return;
      }

      if (
        (targetEx.technique === "superset" || targetEx.technique === "giant") &&
        options.block
      ) {
        const round = targetSet.round;
        const allInRoundDone = options.block.exercises.every((grpEx) => {
          const matched = nextExercises.find((ne) => ne.exerciseId === grpEx.exerciseId);
          const roundSet = matched?.sets.find((st) => st.round === round);
          return roundSet ? roundSet.completed : true;
        });
        if (allInRoundDone && targetEx.restSeconds > 0) {
          onTriggerRest(
            targetEx.restSeconds,
            `${TECHNIQUE_META[targetEx.technique].shortLabel} Round ${round} complete`,
            false
          );
        }
        return;
      }

      if (targetSet.restSeconds > 0) {
        onTriggerRest(targetSet.restSeconds, targetEx.name, false);
      }
    }
  };

  const addSetToExercise = (exerciseId: string, kind: SetEntry["kind"] = "working") => {
    const nextExercises = activeSession.exercises.map((ex) => {
      if (ex.exerciseId !== exerciseId) return ex;
      const lastWorking = [...ex.sets].reverse().find((s) => s.kind === "working");
      const lastAny = ex.sets[ex.sets.length - 1];

      let label = "";
      let suggestedWeight = lastAny?.weight ?? "";
      let targetReps = ex.repRange;
      const restSeconds = ex.restSeconds;
      let round = (lastWorking?.round ?? 0) + 1;

      if (kind === "drop") {
        const dropCount = ex.sets.filter((s) => s.kind === "drop").length;
        label = `D${dropCount + 1}`;
        const prevW = parseNum(lastAny?.weight ?? "");
        suggestedWeight = prevW > 0 ? roundToIncrement(prevW * 0.8, unit) : "";
        targetReps = "AMRAP";
        round = lastWorking?.round ?? 1;
      } else if (kind === "rest-pause") {
        const rpCount = ex.sets.filter((s) => s.kind === "rest-pause").length;
        label = `RP${rpCount + 1}`;
        suggestedWeight = lastWorking?.weight ?? lastAny?.weight ?? "";
        targetReps = "3–6";
        round = lastWorking?.round ?? 1;
      } else {
        const workingCount = ex.sets.filter((s) => s.kind === "working").length;
        label = `${workingCount + 1}`;
        suggestedWeight = lastWorking?.weight ?? "";
        round = workingCount + 1;
      }

      return {
        ...ex,
        sets: [
          ...ex.sets,
          {
            id: uid("set"),
            label,
            kind,
            round,
            targetReps,
            weight: suggestedWeight,
            reps: "",
            rir: kind === "working" ? "" : "0",
            restSeconds,
            completed: false,
          },
        ],
      };
    });

    onUpdateSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: nextExercises,
    });
  };

  const removeSetFromExercise = (exerciseId: string, setId: string) => {
    const nextExercises = activeSession.exercises.map((ex) => {
      if (ex.exerciseId !== exerciseId || ex.sets.length <= 1) return ex;
      const filtered = ex.sets.filter((s) => s.id !== setId);
      let wIdx = 1;
      let dIdx = 1;
      let rIdx = 1;
      const relabeled = filtered.map((s) => {
        if (s.kind === "working") {
          const cur = wIdx++;
          return { ...s, label: `${cur}`, round: cur };
        }
        if (s.kind === "drop") {
          return { ...s, label: `D${dIdx++}` };
        }
        return { ...s, label: `RP${rIdx++}` };
      });
      return { ...ex, sets: relabeled };
    });

    onUpdateSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: nextExercises,
    });
  };

  const copyFirstSetLoad = (exerciseId: string) => {
    const nextExercises = activeSession.exercises.map((ex) => {
      if (ex.exerciseId !== exerciseId) return ex;
      const first = ex.sets.find((s) => s.kind === "working");
      if (!first || !first.weight) return ex;
      return {
        ...ex,
        sets: ex.sets.map((s) =>
          s.kind === "working" && !s.completed ? { ...s, weight: first.weight } : s
        ),
      };
    });
    onUpdateSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: nextExercises,
    });
  };

  /** Load a suggested weight into the sets still to do. Reps are cleared: they'll differ. */
  const applyWeight = (ex: SessionExerciseLog, weight: string) => {
    onUpdateSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: activeSession.exercises.map((e) =>
        e.exerciseId !== ex.exerciseId
          ? e
          : {
              ...e,
              sets: e.sets.map((s) =>
                s.completed || s.kind === "drop" ? s : { ...s, weight, reps: "" }
              ),
            }
      ),
    });
  };

  const askFor = (setId: string, kind: "weight" | "reps") => {
    setPrompt({ setId, kind });
    document.getElementById(`${kind}-${setId}`)?.focus();
  };

  const toggleSetDone = (
    ex: SessionExerciseLog,
    s: SetEntry,
    block: GroupedExerciseBlock,
    weight: string,
    recordToBeat: number
  ) => {
    if (s.completed) {
      setPrompt(null);
      updateExerciseSet(ex.exerciseId, s.id, { completed: false, completedAt: undefined });
      return;
    }
    if (!weight.trim() && !isBodyweightExercise(ex.name)) return askFor(s.id, "weight");
    if (parseNum(s.reps) === 0) return askFor(s.id, "reps");

    setPrompt(s.kind === "working" && !s.rir ? { setId: s.id, kind: "rir" } : null);
    const e1rm = setE1RM({ ...s, weight }, unit, unit);
    if (beatsRecord(e1rm, recordToBeat)) {
      onNewRecord(`New record! ${ex.name}: ${weight} ${unit} × ${s.reps}`);
    }
    updateExerciseSet(
      ex.exerciseId,
      s.id,
      { completed: true, completedAt: new Date().toISOString(), weight },
      { startTimerOnComplete: true, block }
    );
  };

  const openSwap = (ex: SessionExerciseLog) => {
    setSwapTarget(ex);
    setCustomSwapName("");
    setRememberSwap(activeSession.status !== "completed");
  };

  const handleConfirmSwap = (newName: string) => {
    const trimmed = newName.trim();
    if (!swapTarget || !trimmed) return;
    const original = swapTarget.swappedFrom ?? swapTarget.name;
    if (rememberSwap) {
      onRememberSwap(
        swapTarget.exerciseId,
        trimmed === original ? null : { from: original, to: trimmed }
      );
    }
    const prev = getPreviousPerformanceForExercise(trimmed, allSessions, unit, activeSession.id);
    const nextExercises = activeSession.exercises.map((ex) => {
      if (ex.exerciseId !== swapTarget.exerciseId) return ex;
      return {
        ...ex,
        swappedFrom: trimmed === original ? undefined : original,
        name: trimmed,
        // The old exercise's loads don't carry over to a different movement
        sets: ex.sets.map((s) => {
          if (s.completed) return s;
          const match = prev?.sets.find((p) => p.kind === s.kind && p.label === s.label);
          return { ...s, weight: match?.weight ?? "", reps: match?.reps ?? "" };
        }),
      };
    });
    onUpdateSession({
      ...activeSession,
      updatedAt: new Date().toISOString(),
      exercises: nextExercises,
    });
    setSwapTarget(null);
    setCustomSwapName("");
  };

  const renderExerciseSection = (
    ex: SessionExerciseLog,
    block: GroupedExerciseBlock,
    codeLabel?: string
  ) => {
    const prev = getPreviousPerformanceForExercise(ex.name, allSessions, unit, activeSession.id);
    const firstWorkingWeight = ex.sets.find((s) => s.kind === "working")?.weight ?? "";
    const meta = TECHNIQUE_META[ex.technique];
    const isGrouped = block.technique === "superset" || block.technique === "giant";

    const easyWeek = isEasyWeek(program, selectedWeek);
    let suggestion =
      activeSession.status === "completed"
        ? null
        : suggestLoad(prev, ex.repRange, unit, easyWeek);
    // Being ready for more weight, or resting already, isn't being stuck
    if (activeSession.status !== "completed" && !easyWeek && suggestion?.action !== "up") {
      suggestion =
        detectStall(ex.name, ex.repRange, allSessions, activeSession.id, unit) ?? suggestion;
    }
    const stalled = suggestion?.action === "stalled";
    const canApply =
      !!suggestion?.weight &&
      ex.sets.some(
        (s) =>
          s.kind === "working" &&
          !s.completed &&
          parseNum(s.weight) !== parseNum(suggestion.weight)
      );

    // The set holding a new record, if this workout has one
    const priorBest = bestE1RMBefore(ex.name, allSessions, activeSession, unit);
    let recordToBeat = priorBest;
    let recordSetId: string | null = null;
    for (const s of ex.sets) {
      const e1rm = s.completed ? setE1RM(s, unit, unit) : 0;
      if (beatsRecord(e1rm, recordToBeat)) {
        recordToBeat = e1rm;
        recordSetId = s.id;
      }
    }

    return (
      <div
        key={ex.exerciseId}
        className={isGrouped ? "pt-3 first:pt-0" : ""}
      >
        {/* Header Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {codeLabel && (
                <span
                  className={`inline-flex h-5 items-center rounded-md border px-1.5 font-mono text-[10px] font-bold ${meta.badgeClass}`}
                >
                  {codeLabel}
                </span>
              )}
              <h3 className="text-[16px] font-semibold leading-snug text-[#f2f6f5]">
                {ex.name}
              </h3>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#8c9a95]">
              <span>{ex.muscleGroup}</span>
              <span>·</span>
              <span>
                {ex.sets.filter((s) => s.kind === "working").length} sets × {ex.repRange} reps
              </span>
              {!isGrouped && (
                <>
                  <span>·</span>
                  <span>Rest {formatRestTime(ex.restSeconds)}</span>
                </>
              )}
              {ex.swappedFrom && (
                <span className="rounded bg-[#1a2421] px-1.5 py-0.5 text-[10px] text-[#7edab6]">
                  Swapped
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => openSwap(ex)}
            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#2a3633] bg-[#161e1c] px-2.5 py-1.5 text-xs font-medium text-[#d1ddd8] transition hover:border-[#3b4d48] hover:text-white active:scale-95"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Swap
          </button>
        </div>

        {/* Target & Previous Performance Box */}
        <div className="mt-3 rounded-xl border border-[#212b28] bg-[#0c1110] px-3 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#c5d3ce]">
              Target: {ex.repRange} reps · {getRirTarget(weekPhase, ex.heavy)}
            </span>
            {!isGrouped && (
              <span
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
              >
                {meta.shortLabel}
              </span>
            )}
          </div>
          {ex.notes && (
            <p className="mt-1 text-[11px] leading-relaxed text-[#7c8c86]">{ex.notes}</p>
          )}
          {prev && (
            <p className="mt-1 text-[11px] text-[#4ad29d]">
              Prev ({formatDateShort(prev.date)}): {prev.summary} {unit}
            </p>
          )}
          {suggestion && (
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#1c2422] pt-1.5">
              <p
                className={`text-[11px] leading-relaxed ${
                  stalled ? "text-[#eab459]" : "text-[#a3b3ad]"
                }`}
              >
                {suggestion.weight && (
                  <span className="font-semibold text-[#e6eeeb]">
                    {suggestion.action === "hold" ? "Stay at" : "Try"} {suggestion.weight} {unit}.{" "}
                  </span>
                )}
                {suggestion.reason}
              </p>
              <div className="flex shrink-0 flex-col gap-1.5">
              {canApply && (
                <button
                  type="button"
                  onClick={() => applyWeight(ex, suggestion.weight)}
                  className="shrink-0 rounded-lg border border-[#1d4e3c] bg-[#102920] px-2.5 py-1.5 text-[11px] font-semibold text-[#4ad29d] active:scale-95"
                >
                  Use {suggestion.weight} {unit}
                </button>
              )}
              {stalled && (
                <button
                  type="button"
                  onClick={() => openSwap(ex)}
                  className="rounded-lg border border-[#4d3d20] bg-[#211b11] px-2.5 py-1.5 text-[11px] font-semibold text-[#eab459] active:scale-95"
                >
                  Swap it
                </button>
              )}
              </div>
            </div>
          )}
          {ex.technique === "straight" && firstWorkingWeight && ex.sets.length > 1 && (
            <button
              type="button"
              onClick={() => copyFirstSetLoad(ex.exerciseId)}
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#4ad29d] hover:underline"
            >
              <Copy className="h-3 w-3" />
              Apply {firstWorkingWeight} {unit} to remaining straight sets
            </button>
          )}
        </div>

        <ExerciseTools
          key={`${activeSession.id}:${ex.name}`}
          name={ex.name}
          weight={
            ex.sets.find((s) => s.kind === "working" && !s.completed)?.weight || firstWorkingWeight
          }
          unit={unit}
          pref={exercisePrefs[ex.name.trim().toLowerCase()] ?? {}}
          onChangePref={(pref) => onChangePref(ex.name, pref)}
        />

        {/* Sets Table */}
        <div className="mt-3">
          <div className="mb-1.5 grid grid-cols-[34px_1fr_0.82fr_0.66fr_42px] items-center gap-2 px-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#6f7e78]">
            <span className="text-center">Set</span>
            <span>Weight ({unit})</span>
            <span>Reps</span>
            <span className="text-center">RIR</span>
            <span className="text-center">Done</span>
          </div>

          <div className="space-y-2">
            {ex.sets.map((s) => {
              const isDrop = s.kind === "drop";
              const isRP = s.kind === "rest-pause";
              const prevSetIdx = ex.sets.indexOf(s) - 1;
              const prevWeight =
                isDrop && prevSetIdx >= 0 ? parseNum(ex.sets[prevSetIdx].weight) : 0;

              const ask = prompt?.setId === s.id ? prompt.kind : null;

              return (
                <div key={s.id}>
                <div
                  className={`grid grid-cols-[34px_1fr_0.82fr_0.66fr_42px] items-center gap-2 rounded-xl transition ${
                    isDrop
                      ? "border-l-2 border-[#eab459]/70 bg-[#18150f]/60 pl-1"
                      : isRP
                      ? "border-l-2 border-[#f0838d]/70 bg-[#1a1113]/60 pl-1"
                      : ""
                  }`}
                >
                  {/* Set Label */}
                  <div className="flex flex-col items-center justify-center">
                    <span
                      className={`font-mono text-xs font-bold ${
                        isDrop
                          ? "text-[#eab459]"
                          : isRP
                          ? "text-[#f0838d]"
                          : s.completed
                          ? "text-[#1ed08b]"
                          : "text-[#8c9a95]"
                      }`}
                    >
                      {s.label}
                    </span>
                    {s.id === recordSetId && (
                      <Trophy
                        className="h-3 w-3 text-[#eab459]"
                        role="img"
                        aria-label="New record"
                      />
                    )}
                    {isRP && (
                      <span className="text-[9px] text-[#c7727b]">
                        {ex.restPauseSeconds ?? 15}s
                      </span>
                    )}
                    {isDrop && prevWeight > 0 && !s.weight && (
                      <button
                        type="button"
                        onClick={() =>
                          updateExerciseSet(ex.exerciseId, s.id, {
                            weight: roundToIncrement(prevWeight * 0.8, unit),
                          })
                        }
                        className="text-[9px] text-[#eab459] underline"
                      >
                        -20%
                      </button>
                    )}
                  </div>

                  {/* Weight Input */}
                  <input
                    id={`weight-${s.id}`}
                    type="text"
                    inputMode="decimal"
                    value={s.weight}
                    placeholder={isDrop && prevWeight > 0 ? roundToIncrement(prevWeight * 0.8, unit) : "0"}
                    onChange={(e) => {
                      if (ask === "weight") setPrompt(null);
                      updateExerciseSet(ex.exerciseId, s.id, {
                        weight: sanitizeDecimal(e.target.value),
                      });
                    }}
                    className={`h-[42px] w-full rounded-xl border px-2.5 text-sm font-semibold text-[#f2f6f5] outline-none transition placeholder:text-[#4e5b56] focus:border-[#18b77a] ${
                      s.completed
                        ? "border-[#2a3f37] bg-[#131c19]"
                        : "border-[#242f2c] bg-[#141b19]"
                    }`}
                    aria-label={`${ex.name} set ${s.label} weight`}
                  />

                  {/* Reps Input */}
                  <input
                    id={`reps-${s.id}`}
                    type="text"
                    inputMode="numeric"
                    value={s.reps}
                    placeholder={s.targetReps === "AMRAP" ? "Max" : ex.repRange}
                    onChange={(e) => {
                      if (ask === "reps") setPrompt(null);
                      updateExerciseSet(ex.exerciseId, s.id, {
                        reps: e.target.value.replace(/[^0-9]/g, ""),
                      });
                    }}
                    onBlur={() => {
                      // A finished set whose reps were cleared no longer counts
                      if (!s.completed || parseNum(s.reps) > 0) return;
                      setPrompt({ setId: s.id, kind: "reps" });
                      updateExerciseSet(ex.exerciseId, s.id, {
                        completed: false,
                        completedAt: undefined,
                      });
                    }}
                    className={`h-[42px] w-full rounded-xl border px-2.5 text-sm font-semibold text-[#f2f6f5] outline-none transition placeholder:text-[#4e5b56] focus:border-[#18b77a] ${
                      s.completed
                        ? "border-[#2a3f37] bg-[#131c19]"
                        : "border-[#242f2c] bg-[#141b19]"
                    }`}
                    aria-label={`${ex.name} set ${s.label} reps`}
                  />

                  {/* RIR: opens the choices under the row */}
                  <button
                    type="button"
                    onClick={() =>
                      setPrompt(ask === "rir" ? null : { setId: s.id, kind: "rir" })
                    }
                    aria-expanded={ask === "rir"}
                    className={`h-[42px] w-full rounded-xl border px-1 text-center text-xs font-medium outline-none transition focus-visible:border-[#18b77a] ${
                      s.rir ? "text-[#d8e3df]" : "text-[#55635e]"
                    } ${
                      ask === "rir"
                        ? "border-[#18b77a] bg-[#141b19]"
                        : s.completed
                        ? "border-[#2a3f37] bg-[#131c19]"
                        : "border-[#242f2c] bg-[#141b19]"
                    }`}
                    aria-label={`${ex.name} set ${s.label} reps in reserve: ${s.rir || "not set"}`}
                  >
                    {s.rir || "RIR"}
                  </button>

                  {/* Done Button */}
                  <button
                    type="button"
                    onClick={() =>
                      toggleSetDone(
                        ex,
                        s,
                        block,
                        !s.weight && isDrop && prevWeight > 0
                          ? roundToIncrement(prevWeight * 0.8, unit)
                          : !s.weight && isRP
                          ? firstWorkingWeight
                          : s.weight,
                        recordToBeat
                      )
                    }
                    aria-label={`Mark set ${s.label} ${s.completed ? "incomplete" : "complete"}`}
                    className={`flex h-[42px] w-[42px] items-center justify-center rounded-xl border transition active:scale-90 ${
                      s.completed
                        ? "border-[#1ed08b] bg-[#18b77a] text-[#051a11] shadow-[0_0_16px_rgba(24,183,122,0.3)]"
                        : "border-[#2b3734] bg-[#161e1c] text-[#5c6b66] hover:border-[#3d4f4a] hover:text-[#a6b5af]"
                    }`}
                  >
                    <Check className="h-4.5 w-4.5 stroke-[2.75]" />
                  </button>
                </div>
                {(ask === "weight" || ask === "reps") && (
                  <p role="alert" className="mt-1 pl-11 text-[11px] font-medium text-[#eab459]">
                    {ask === "reps"
                      ? "Enter your reps to finish this set."
                      : "Enter the weight, or 0 for bodyweight."}
                  </p>
                )}
                {ask === "rir" && (
                  <div className="mt-1.5 flex items-center gap-1.5 rounded-xl border border-[#212b28] bg-[#0c1110] p-1.5">
                    <span className="flex-1 pl-1.5 text-[11px] leading-tight text-[#a3b3ad]">
                      How many more reps could you have done?
                    </span>
                    {RIR_CHOICES.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={s.rir === choice}
                        onClick={() => {
                          setPrompt(null);
                          updateExerciseSet(ex.exerciseId, s.id, {
                            rir: s.rir === choice ? "" : choice,
                          });
                        }}
                        className={`h-10 w-10 shrink-0 rounded-lg border text-sm font-semibold active:scale-95 ${
                          s.rir === choice
                            ? "border-[#1ed08b] bg-[#18b77a] text-[#051a11]"
                            : "border-[#2b3734] bg-[#161e1c] text-[#d8e3df]"
                        }`}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                )}
                </div>
              );
            })}
          </div>

          {/* Inline Set Actions */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => addSetToExercise(ex.exerciseId, "working")}
              className="inline-flex items-center gap-1 rounded-lg border border-[#24302d] bg-[#141a19] px-2.5 py-1 text-[11px] font-medium text-[#a3b3ad] transition hover:border-[#354642] hover:text-[#f2f6f5]"
            >
              <Plus className="h-3 w-3" />
              Set
            </button>
            {ex.technique === "drop" && (
              <button
                type="button"
                onClick={() => addSetToExercise(ex.exerciseId, "drop")}
                className="inline-flex items-center gap-1 rounded-lg border border-[#4d3d20] bg-[#211b11] px-2.5 py-1 text-[11px] font-medium text-[#eab459] transition hover:bg-[#2b2315]"
              >
                <Zap className="h-3 w-3" />
                Drop
              </button>
            )}
            {ex.technique === "rest-pause" && (
              <button
                type="button"
                onClick={() => addSetToExercise(ex.exerciseId, "rest-pause")}
                className="inline-flex items-center gap-1 rounded-lg border border-[#52292f] bg-[#241417] px-2.5 py-1 text-[11px] font-medium text-[#f0838d] transition hover:bg-[#2e191d]"
              >
                <Play className="h-3 w-3" />
                Mini-Set ({ex.restPauseSeconds ?? 15}s)
              </button>
            )}
            {ex.sets.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  removeSetFromExercise(ex.exerciseId, ex.sets[ex.sets.length - 1].id)
                }
                className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#6d7c77] transition hover:text-[#f0838d]"
              >
                <Trash2 className="h-3 w-3" />
                Remove last
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const sessionVolume = calcSessionVolume(activeSession, unit);
  const isCompletedSession = activeSession.status === "completed";

  return (
    <div className="space-y-4">
      {/* Week / Day Selector Card — matches UI reference screenshot */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-medium text-[#8c9a95]">Week</span>
            <div className="relative">
              <select
                value={selectedWeek}
                onChange={(e) => onSelectWeek(Number(e.target.value) as WeekNumber)}
                className="appearance-none rounded-xl border border-[#2a3532] bg-[#141b19] py-2 pl-3.5 pr-9 text-sm font-semibold text-[#f2f6f5] outline-none transition focus:border-[#18b77a]"
                aria-label="Select week in 20-week plan"
              >
                {([1, 2, 3, 4] as WeekNumber[]).map((w) => {
                  const gw = getGlobalWeek(blockNumber, w);
                  return (
                    <option key={w} value={w} className="bg-[#111615]">
                      Week {gw} (B{blockNumber}·W{w})
                      {completedWeeks.includes(w) ? " ✓" : ""}
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8c9a95]" />
            </div>
          </div>

          <span className="shrink-0 rounded-lg border border-[#22302c] bg-[#151c1a] px-2.5 py-1 text-[11px] font-medium text-[#9eb0aa]">
            Block {blockNumber}/5 · W{blockStart}–{blockEnd}
          </span>
        </div>

        {/* Phase Pill & Program Switch Indicator */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1d4e3c] bg-[#102920] px-3 py-1 text-xs font-semibold text-[#3fd298]">
            {weekPhase.label} · {weekPhase.rirTarget}
          </span>
          <span className="text-[11px] font-medium text-[#7c8c86]">
            {blockNumber < 5
              ? `Week ${globalWeek}/20 · switches after W${blockEnd}`
              : `Week ${globalWeek}/20 · final block`}
          </span>
        </div>

        {/* Day Pills */}
        <div className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1">
          {program.days.map((day) => {
            const isActive = !isPastBlock && day.id === selectedDay.id;
            const isDayDone = completedDaysForWeek.has(day.id);
            return (
              <button
                key={day.id}
                type="button"
                onClick={() => onSelectDay(day.id)}
                className={`relative shrink-0 rounded-xl border px-3.5 py-2 text-sm font-semibold transition active:scale-95 ${
                  isActive
                    ? "border-[#18b77a] bg-[#0f2920] text-[#45d99f]"
                    : "border-[#25302d] bg-[#151c1a] text-[#a5b4ae] hover:border-[#364541] hover:text-[#e6efeb]"
                }`}
              >
                {day.name}
                {(isActive || isDayDone) && (
                  <span
                    className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${
                      isDayDone ? "bg-[#1ed08b]" : "bg-[#18b77a]/80"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Week Guidance */}
        <p className="mt-3 text-xs leading-relaxed text-[#92a29c]">
          {weekPhase.guidance}
        </p>

        {/* Set Progress Bar */}
        <div className="mt-4 flex items-center gap-3">
          <span className="shrink-0 text-xs font-bold tabular-nums text-[#e6eeeb]">
            {doneSets} / {totalSets} sets
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#1d2724]">
            <div
              className="h-full rounded-full bg-[#18b77a] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {sessionVolume > 0 && (
            <span className="shrink-0 text-[11px] font-medium tabular-nums text-[#8c9a95]">
              {Math.round(sessionVolume).toLocaleString()} {unit}
            </span>
          )}
        </div>
      </section>

      {isPastBlock && !isCompletedSession && (
        <p className="rounded-2xl border border-[#4d3d20] bg-[#1e180f] px-4 py-3 text-xs text-[#eab459]">
          Unfinished log from an earlier block: {activeSession.programName} · Week{" "}
          {activeSession.week} · {activeSession.dayName}. Tap a day above to return to your
          current block.
        </p>
      )}

      {/* Completed Session Banner */}
      {isCompletedSession && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#1f5642] bg-[#0f241c] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 shrink-0 text-[#1ed08b]" />
            <div>
              <p className="text-sm font-semibold text-[#e6f5ee]">
                Workout saved to History
              </p>
              <p className="text-[11px] text-[#7fb9a2]">
                {isPastBlock ? `${activeSession.programName} · ` : ""}
                Week {activeSession.week} · {activeSession.dayName} ·{" "}
                {Math.round(sessionVolume).toLocaleString()} {unit} volume
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStartFreshSession}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#2a6b52] bg-[#143328] px-2.5 py-1.5 text-xs font-semibold text-[#6ee7b7] hover:bg-[#194032]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            New Log
          </button>
        </div>
      )}

      {/* Exercise Cards */}
      <div className="space-y-3.5">
        {blocks.map((block, bIdx) => {
          const isSuperset = block.technique === "superset";
          const isGiant = block.technique === "giant";
          const isGrouped = isSuperset || isGiant;
          const meta = TECHNIQUE_META[block.technique];

          if (isGrouped) {
            const prefix = isSuperset ? String.fromCharCode(65 + (bIdx % 26)) : "G";
            const sharedRest = block.exercises[0]?.restSeconds ?? 90;
            return (
              <section
                key={block.groupId}
                className={`rounded-2xl border bg-[#101514] p-4 ${
                  isGiant ? "border-[#3c2a50]" : "border-[#223f52]"
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#1f2926] pb-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${meta.badgeClass}`}
                    >
                      <Link2 className="h-3 w-3" />
                      {meta.shortLabel}
                    </span>
                    <span className="truncate text-xs font-semibold text-[#d3dfda]">
                      {block.groupTitle ||
                        `${block.exercises.length} exercises back-to-back`}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-[#8c9a95]">
                    Rest {formatRestTime(sharedRest)}
                  </span>
                </div>

                <div
                  className={`space-y-4 border-l-2 pl-3 ${
                    isGiant ? "border-[#7c53b0]/60" : "border-[#3d89ba]/60"
                  }`}
                >
                  {block.exercises.map((ex, idx) =>
                    renderExerciseSection(ex, block, `${prefix}${idx + 1}`)
                  )}
                </div>
              </section>
            );
          }

          return (
            <section
              key={block.groupId}
              className="rounded-2xl border border-[#202927] bg-[#101514] p-4"
            >
              {renderExerciseSection(block.exercises[0], block)}
            </section>
          );
        })}
      </div>

      <CardioCard
        key={activeSession.id}
        cardio={activeSession.cardio}
        plan={
          (!isPastBlock && planCardio(selectedDay, isEasyWeek(program, selectedWeek))) ||
          DEFAULT_CARDIO
        }
        onChange={(cardio) =>
          onUpdateSession({ ...activeSession, updatedAt: new Date().toISOString(), cardio })
        }
      />

      {/* Session Notes & Finish Button */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="mb-4 flex items-center justify-between gap-3">
          <label
            htmlFor="workout-date"
            className="text-xs font-semibold uppercase tracking-wider text-[#7c8c86]"
          >
            Workout Date
          </label>
          <input
            id="workout-date"
            type="date"
            value={localDate(new Date(activeSession.startedAt))}
            max={localDate()}
            onChange={(e) => {
              const date = e.target.value;
              // Ignore cleared, half-typed and future dates
              if (date < "2020-01-01" || date > localDate()) return;
              onUpdateSession(moveSessionTo(activeSession, date));
            }}
            className="rounded-xl border border-[#232f2c] bg-[#141a19] px-3 py-2 text-sm text-[#e8f0ed] outline-none [color-scheme:dark] focus:border-[#18b77a]"
          />
        </div>
        <label
          htmlFor="session-notes"
          className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#7c8c86]"
        >
          Session Notes
        </label>
        <textarea
          id="session-notes"
          rows={2}
          value={activeSession.notes ?? ""}
          onChange={(e) =>
            onUpdateSession({
              ...activeSession,
              updatedAt: new Date().toISOString(),
              notes: e.target.value,
            })
          }
          placeholder="Pump, joint feel, weight jumps for next week..."
          className="w-full resize-none rounded-xl border border-[#232f2c] bg-[#141a19] px-3 py-2.5 text-sm text-[#e8f0ed] outline-none placeholder:text-[#52605b] focus:border-[#18b77a]"
        />

        <div className="mt-3 flex items-center gap-2">
          {!isCompletedSession ? (
            <button
              type="button"
              onClick={() => setShowFinishConfirm(true)}
              disabled={doneSets === 0}
              className="disabled:cursor-not-allowed disabled:opacity-40 flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#18b77a] px-4 py-3 text-sm font-bold text-[#051a11] transition hover:bg-[#1ed08b] active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4" />
              Finish & Save Workout ({doneSets}/{totalSets} sets)
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartFreshSession}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#285a47] bg-[#122b22] px-4 py-3 text-sm font-semibold text-[#6ee7b7] transition hover:bg-[#17362b]"
            >
              <RotateCcw className="h-4 w-4" />
              Start Another Session for {selectedDay.name}
            </button>
          )}
        </div>
      </section>

      {/* Swap Exercise Modal */}
      {swapTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-[#283430] bg-[#101514] p-4 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#f2f6f5]">Swap Exercise</h3>
                <p className="text-xs text-[#8c9a95]">
                  Replace <span className="text-[#dce8e3]">{swapTarget.name}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close swap modal"
                onClick={() => setSwapTarget(null)}
                className="rounded-lg p-1.5 text-[#8c9a95] hover:bg-[#19211f] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-3 flex items-center gap-2.5 text-xs text-[#d1ddd8]">
              <input
                type="checkbox"
                checked={rememberSwap}
                onChange={(e) => setRememberSwap(e.target.checked)}
                className="h-4 w-4 accent-[#18b77a]"
              />
              Do this every week, not just today
            </label>

            {swapTarget.swappedFrom && (
              <button
                type="button"
                onClick={() => handleConfirmSwap(swapTarget.swappedFrom ?? "")}
                className="mt-3 flex w-full items-center justify-between rounded-xl border border-[#1d4e3c] bg-[#102920] px-3.5 py-2.5 text-left text-sm font-medium text-[#6ee7b7]"
              >
                <span>Back to {swapTarget.swappedFrom}</span>
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}

            {swapTarget.alternatives && swapTarget.alternatives.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6f7e78]">
                  Suggested Alternatives
                </p>
                <div className="space-y-1.5">
                  {swapTarget.alternatives.filter((alt) => alt !== swapTarget.name).map((alt) => (
                    <button
                      key={alt}
                      type="button"
                      onClick={() => handleConfirmSwap(alt)}
                      className="flex w-full items-center justify-between rounded-xl border border-[#24302d] bg-[#141b19] px-3.5 py-2.5 text-left text-sm font-medium text-[#e4eeea] transition hover:border-[#18b77a] hover:bg-[#11261e]"
                    >
                      <span>{alt}</span>
                      <ArrowLeftRight className="h-3.5 w-3.5 text-[#18b77a]" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6f7e78]">
                Custom Exercise Name
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customSwapName}
                  onChange={(e) => setCustomSwapName(e.target.value)}
                  placeholder="e.g., Machine Chest Press"
                  className="flex-1 rounded-xl border border-[#2a3633] bg-[#141b19] px-3 py-2.5 text-sm text-[#f2f6f5] outline-none focus:border-[#18b77a]"
                />
                <button
                  type="button"
                  disabled={!customSwapName.trim()}
                  onClick={() => handleConfirmSwap(customSwapName)}
                  className="rounded-xl bg-[#18b77a] px-4 py-2.5 text-sm font-bold text-[#051a11] transition hover:bg-[#1ed08b] disabled:opacity-40"
                >
                  Use
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Finish Confirmation Modal */}
      {showFinishConfirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-2xl border border-[#283430] bg-[#101514] p-5 shadow-2xl">
            <h3 className="text-lg font-bold text-[#f2f6f5]">
              Complete {activeSession.dayName}?
            </h3>
            <p className="mt-1 text-sm text-[#8c9a95]">
              Saving Week {activeSession.week} · {activeSession.programName} to your history.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-[#222d2a] bg-[#141b19] p-3">
                <p className="text-[11px] text-[#7c8c86]">Sets Completed</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-[#f2f6f5]">
                  {doneSets} / {totalSets}
                </p>
              </div>
              <div className="rounded-xl border border-[#222d2a] bg-[#141b19] p-3">
                <p className="text-[11px] text-[#7c8c86]">Total Volume</p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-[#1ed08b]">
                  {Math.round(sessionVolume).toLocaleString()} {unit}
                </p>
              </div>
            </div>
            {activeSession.cardio && (
              <p
                className={`mt-3 text-xs ${
                  activeSession.cardio.completed ? "text-[#4ad29d]" : "text-[#eab459]"
                }`}
              >
                {activeSession.cardio.completed
                  ? `Cardio done: ${activeSession.cardio.minutes} min ${activeSession.cardio.type}`
                  : "Cardio isn't ticked off yet. You can still add it after saving."}
              </p>
            )}
            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setShowFinishConfirm(false)}
                className="flex-1 rounded-xl border border-[#2a3633] bg-[#151c1a] py-2.5 text-sm font-semibold text-[#cbd6d2] hover:bg-[#1a2421]"
              >
                Keep Lifting
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowFinishConfirm(false);
                  onFinishSession();
                }}
                className="flex-1 rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b]"
              >
                Save Session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
