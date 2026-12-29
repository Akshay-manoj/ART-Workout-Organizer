import type {
  BlockNumber,
  ExerciseSwap,
  ProgramCycle,
  ProgramExercise,
  SessionExerciseLog,
  SetEntry,
  Unit,
  WeekNumber,
  WeekPhase,
  WorkoutDay,
  WorkoutGroup,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import { createCardioLog, planCardio } from "./cardio";

export function getCycleBlockNumber(cycle: ProgramCycle | undefined): BlockNumber {
  if (!cycle) return 1;
  if (cycle.blockNumber && cycle.blockNumber >= 1 && cycle.blockNumber <= 5) {
    return cycle.blockNumber;
  }
  const mod = ((Math.max(1, cycle.cycleNumber) - 1) % 5) + 1;
  return mod as BlockNumber;
}

export function getGlobalWeek(blockNumber: BlockNumber, weekInBlock: WeekNumber): number {
  return (blockNumber - 1) * 4 + weekInBlock;
}

export function getBlockWeekRange(blockNumber: BlockNumber): { start: number; end: number } {
  const start = (blockNumber - 1) * 4 + 1;
  return { start, end: start + 3 };
}

export function uid(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatRestTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function formatDateFull(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDuration(startIso: string, endIso?: string): string {
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  const mins = Math.max(1, Math.round((end - start) / 60000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function parseNum(val: string): number {
  const n = parseFloat(val);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

const LB_PER_KG = 2.20462262;

export function convertWeight(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return from === "kg" ? value * LB_PER_KG : value / LB_PER_KG;
}

/** Convert an entered weight, leaving blanks and same-unit values untouched. */
export function convertWeightText(weight: string, from: Unit, to: Unit): string {
  const value = parseNum(weight);
  if (from === to || value === 0) return weight;
  const rounded = Math.round(convertWeight(value, from, to) * 100) / 100;
  // Absorb rounding error so 135 lb -> kg -> lb returns 135, not 134.99
  const half = Math.round(rounded * 2) / 2;
  return String(to === "lb" && Math.abs(rounded - half) < 0.012 ? half : rounded);
}

/** Keep digits and one decimal point; accepts a comma as the decimal separator. */
export function sanitizeDecimal(input: string): string {
  const [whole, ...rest] = input.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".");
  return rest.length > 0 ? `${whole}.${rest.join("")}` : whole;
}

export function formatWeightValue(val: number): string {
  if (!Number.isFinite(val) || val === 0) return "0";
  return val % 1 === 0 ? val.toFixed(0) : val.toFixed(1);
}

export function roundToIncrement(weight: number, unit: Unit): string {
  if (!Number.isFinite(weight) || weight <= 0) return "";
  const inc = unit === "kg" ? 2.5 : 5;
  const rounded = Math.max(inc, Math.round(weight / inc) * inc);
  return formatWeightValue(rounded);
}

/** Smallest sensible jump: light dumbbell and cable work moves in smaller steps. */
export function stepFor(weight: number, unit: Unit): number {
  if (unit === "kg") return weight < 10 ? 1 : 2.5;
  return weight < 20 ? 2.5 : 5;
}

export function estimateE1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function calcSessionVolume(session: WorkoutSession, unit: Unit): number {
  const total = session.exercises.reduce((sum, ex) => {
    return (
      sum +
      ex.sets.reduce((s, set) => {
        if (!set.completed) return s;
        return s + parseNum(set.weight) * parseNum(set.reps);
      }, 0)
    );
  }, 0);
  return convertWeight(total, session.unit ?? unit, unit);
}

/** Re-express every set weight in another unit. */
export function convertSessionUnit(session: WorkoutSession, unit: Unit): WorkoutSession {
  const from = session.unit ?? unit;
  if (from === unit) return { ...session, unit };
  return {
    ...session,
    unit,
    exercises: session.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((s) => ({ ...s, weight: convertWeightText(s.weight, from, unit) })),
    })),
  };
}

export function calcSessionSetStats(session: WorkoutSession): {
  completed: number;
  total: number;
} {
  let completed = 0;
  let total = 0;
  for (const ex of session.exercises) {
    for (const s of ex.sets) {
      total += 1;
      if (s.completed) completed += 1;
    }
  }
  return { completed, total };
}

export function calcDayPlannedSets(day: WorkoutDay): number {
  let total = 0;
  for (const group of day.groups) {
    for (const ex of group.exercises) {
      if (group.technique === "drop") {
        total += ex.sets + (ex.dropCount ?? 2);
      } else if (group.technique === "rest-pause") {
        total += ex.sets + (ex.restPauseSegments ?? 2);
      } else {
        total += ex.sets;
      }
    }
  }
  return total;
}

/** The week's effort target, held at 1–2 RIR for heavy barbell lifts. */
export function getRirTarget(phase: WeekPhase, heavy?: boolean): string {
  const lowest = phase.rirTarget.match(/\d+/);
  return heavy && lowest && Number(lowest[0]) < 1 ? "1–2 RIR" : phase.rirTarget;
}

export function buildSetsForExercise(
  technique: WorkoutProgram["days"][number]["groups"][number]["technique"],
  setsCount: number,
  repRange: string,
  restSeconds: number,
  options?: {
    dropCount?: number;
    restPauseSegments?: number;
    restPauseSeconds?: number;
    previousSets?: SetEntry[];
  }
): SetEntry[] {
  const result: SetEntry[] = [];
  const prevWorking = (options?.previousSets ?? []).filter((s) => s.kind === "working");
  const prevDrops = (options?.previousSets ?? []).filter((s) => s.kind === "drop");
  const prevRPs = (options?.previousSets ?? []).filter((s) => s.kind === "rest-pause");

  const safeCount = Math.max(1, setsCount);

  if (technique === "drop") {
    const dropCount = Math.max(1, options?.dropCount ?? 2);
    for (let i = 0; i < safeCount; i++) {
      const prev = prevWorking[i] ?? prevWorking[prevWorking.length - 1];
      const isLastWorking = i === safeCount - 1;
      result.push({
        id: uid("set"),
        label: `${i + 1}`,
        kind: "working",
        round: i + 1,
        targetReps: repRange,
        weight: prev?.weight ?? "",
        reps: prev?.reps ?? "",
        rir: "",
        restSeconds: isLastWorking ? 0 : restSeconds,
        completed: false,
      });

      if (isLastWorking) {
        for (let d = 0; d < dropCount; d++) {
          const prevD = prevDrops[d];
          result.push({
            id: uid("set"),
            label: `D${d + 1}`,
            kind: "drop",
            round: i + 1,
            targetReps: "AMRAP",
            weight: prevD?.weight ?? "",
            reps: prevD?.reps ?? "",
            rir: "0",
            restSeconds: d === dropCount - 1 ? restSeconds : 0,
            completed: false,
          });
        }
      }
    }
    return result;
  }

  if (technique === "rest-pause") {
    const segCount = Math.max(1, options?.restPauseSegments ?? 2);
    const rpRest = options?.restPauseSeconds ?? 15;
    for (let i = 0; i < safeCount; i++) {
      const prev = prevWorking[i] ?? prevWorking[prevWorking.length - 1];
      const isLast = i === safeCount - 1;
      result.push({
        id: uid("set"),
        label: `${i + 1}`,
        kind: "working",
        round: i + 1,
        targetReps: repRange,
        weight: prev?.weight ?? "",
        reps: prev?.reps ?? "",
        rir: "",
        restSeconds: isLast ? rpRest : restSeconds,
        completed: false,
      });

      if (isLast) {
        for (let r = 0; r < segCount; r++) {
          const prevR = prevRPs[r];
          result.push({
            id: uid("set"),
            label: `RP${r + 1}`,
            kind: "rest-pause",
            round: i + 1,
            targetReps: "3–6",
            weight: prevR?.weight ?? prev?.weight ?? "",
            reps: prevR?.reps ?? "",
            rir: "0",
            restSeconds: r === segCount - 1 ? restSeconds : rpRest,
            completed: false,
          });
        }
      }
    }
    return result;
  }

  // Normal, Straight, Superset, Giant
  for (let i = 0; i < safeCount; i++) {
    const prev = prevWorking[i] ?? prevWorking[prevWorking.length - 1];
    result.push({
      id: uid("set"),
      label: `${i + 1}`,
      kind: "working",
      round: i + 1,
      targetReps: repRange,
      weight: prev?.weight ?? "",
      reps: prev?.reps ?? "",
      rir: "",
      restSeconds,
      completed: false,
    });
  }

  return result;
}

export function isEasyWeek(program: WorkoutProgram, week: WeekNumber): boolean {
  return program.weekPhases.find((p) => p.week === week)?.halfSets ?? false;
}

/** Working sets per exercise for a day, halved in easy weeks. */
export function planDaySets(
  day: WorkoutDay,
  easyWeek: boolean
): { group: WorkoutGroup; exercise: ProgramExercise; sets: number }[] {
  // Halving odd set counts: round up for one group, down for the next, so the day averages half
  let roundUp = true;
  return day.groups.flatMap((group) => {
    const halve = roundUp ? Math.ceil : Math.floor;
    if (group.exercises.some((e) => e.sets > 1 && e.sets % 2 === 1)) roundUp = !roundUp;
    return group.exercises.map((exercise) => ({
      group,
      exercise,
      sets: Math.max(1, easyWeek ? halve(exercise.sets / 2) : exercise.sets),
    }));
  });
}

export function createSessionFromDay(
  program: WorkoutProgram,
  cycle: ProgramCycle,
  day: WorkoutDay,
  week: WeekNumber,
  previousSessions: WorkoutSession[],
  unit: Unit,
  swaps: Record<string, ExerciseSwap> = {}
): WorkoutSession {
  const now = new Date().toISOString();

  // Build map of most recent completed sets per exercise name
  const lastByName = new Map<string, SetEntry[]>();
  // Easy weeks have no drops, so drop weights can come from an earlier workout
  const lastDropsByName = new Map<string, SetEntry[]>();
  const sortedPrev = [...previousSessions]
    .filter((s) => s.status === "completed")
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));

  for (const s of sortedPrev) {
    for (const ex of s.exercises) {
      const key = ex.name.trim().toLowerCase();
      const convert = (st: SetEntry) => ({
        ...st,
        weight: convertWeightText(st.weight, s.unit ?? unit, unit),
      });
      if (!lastByName.has(key) && ex.sets.some((st) => st.completed)) {
        lastByName.set(key, ex.sets.map(convert));
      }
      if (!lastDropsByName.has(key)) {
        const drops = ex.sets.filter((st) => st.kind === "drop");
        if (drops.some((st) => st.completed)) lastDropsByName.set(key, drops.map(convert));
      }
    }
  }

  const easyWeek = isEasyWeek(program, week);
  const exercises = planDaySets(day, easyWeek).map(
    ({ group, exercise: ex, sets }): SessionExerciseLog => {
      const swap = swaps[ex.id];
      const name = swap?.from === ex.name && swap.to ? swap.to : ex.name;
      const key = name.trim().toLowerCase();
      const restSeconds =
        group.technique === "superset" || group.technique === "giant"
          ? group.restSeconds
          : ex.restSeconds;
      return {
        exerciseId: ex.id,
        name,
        swappedFrom: name === ex.name ? undefined : ex.name,
        muscleGroup: ex.muscleGroup,
        heavy: ex.heavy,
        technique: group.technique,
        groupId: group.id,
        groupTitle: group.title,
        repRange: ex.repRange,
        restSeconds,
        restPauseSeconds: group.restPauseSeconds ?? 15,
        notes: ex.notes,
        alternatives: ex.alternatives,
        sets: buildSetsForExercise(
          easyWeek ? "normal" : group.technique,
          sets,
          ex.repRange,
          restSeconds,
          {
            dropCount: ex.dropCount,
            restPauseSegments: ex.restPauseSegments,
            restPauseSeconds: group.restPauseSeconds ?? 15,
            previousSets: [
              ...(lastByName.get(key) ?? []).filter((s) => s.kind !== "drop"),
              ...(lastDropsByName.get(key) ?? []),
            ],
          }
        ),
      };
    }
  );

  const cardio = planCardio(day, easyWeek);

  return {
    id: uid("sess"),
    cycleId: cycle.id,
    programId: program.id,
    programName: program.name,
    dayId: day.id,
    dayName: day.name,
    week,
    easyWeek,
    unit,
    startedAt: now,
    updatedAt: now,
    status: "in_progress",
    exercises,
    cardio: cardio && createCardioLog(cardio),
  };
}

/** A week is complete once every training day in the program has a finished workout. */
export function getCycleProgress(
  cycle: ProgramCycle | undefined,
  program: WorkoutProgram | undefined,
  sessions: WorkoutSession[]
): {
  completedWeeks: WeekNumber[];
  daysElapsed: number;
  isComplete: boolean;
  canSwitchProgram: boolean;
  sessionsInCycle: WorkoutSession[];
} {
  if (!cycle) {
    return {
      completedWeeks: [],
      daysElapsed: 0,
      isComplete: true,
      canSwitchProgram: true,
      sessionsInCycle: [],
    };
  }

  const sessionsInCycle = sessions.filter(
    (s) => s.cycleId === cycle.id && s.status === "completed"
  );
  // Days without exercises can't be logged, so they don't hold a week back
  const requiredDays = (program?.days ?? []).filter((d) => calcDayPlannedSets(d) > 0);
  const finished = new Set(sessionsInCycle.map((s) => `${s.week}:${s.dayId}`));
  const completedWeeks = ([1, 2, 3, 4] as WeekNumber[]).filter(
    (w) => requiredDays.length > 0 && requiredDays.every((d) => finished.has(`${w}:${d.id}`))
  );
  const startMs = new Date(cycle.startDate).getTime();
  const daysElapsed = Math.max(0, Math.floor((Date.now() - startMs) / 86400000));
  const isComplete = completedWeeks.length === 4 || daysElapsed >= 28;

  return {
    completedWeeks,
    daysElapsed,
    isComplete,
    canSwitchProgram: isComplete,
    sessionsInCycle,
  };
}

export interface PreviousPerformance {
  date: string;
  summary: string;
  /** Rep range the sets were done for. */
  repRange: string;
  allWorkingDone: boolean;
  /** Completed sets only. */
  sets: SetEntry[];
}

export function getPreviousPerformanceForExercise(
  exerciseName: string,
  sessions: WorkoutSession[],
  unit: Unit,
  excludeSessionId?: string
): PreviousPerformance | null {
  const key = exerciseName.trim().toLowerCase();
  const candidates = sessions
    .filter((s) => s.status === "completed" && s.id !== excludeSessionId)
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));

  for (const s of candidates) {
    const match = s.exercises.find(
      (ex) => ex.name.trim().toLowerCase() === key && ex.sets.some((st) => st.completed)
    );
    if (match) {
      const done = match.sets
        .filter((st) => st.completed)
        .map((st) => ({
          ...st,
          weight: convertWeightText(st.weight, s.unit ?? unit, unit),
        }));
      const summary = done
        .slice(0, 4)
        .map((st) => `${st.weight || "0"}×${st.reps || "0"}`)
        .join(", ");
      return {
        date: s.completedAt ?? s.startedAt,
        summary,
        repRange: match.repRange,
        allWorkingDone: match.sets.every((st) => st.kind !== "working" || st.completed),
        sets: done,
      };
    }
  }
  return null;
}

let audioCtx: AudioContext | null = null;

/**
 * Create/resume the shared audio context. Must be called from a tap handler:
 * mobile browsers keep contexts created outside a user gesture suspended.
 */
export function primeTimerAudio(): void {
  try {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx ??= new AudioCtx();
    if (audioCtx.state !== "running") audioCtx.resume().catch(() => undefined);
  } catch {
    // Ignore audio errors on restricted mobile contexts
  }
}

export function playTimerChime(): void {
  try {
    primeTimerAudio();
    if (!audioCtx) return;
    const ctx = audioCtx;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = ctx.currentTime + idx * 0.14;
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, at);
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.28);
    });
  } catch {
    // Ignore audio errors on restricted mobile contexts
  }
}

export function triggerHaptic(pattern: number | number[] = 40): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration API
  }
}
