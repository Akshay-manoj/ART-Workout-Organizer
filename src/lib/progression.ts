import type {
  SetEntry,
  Unit,
  WeekNumber,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import {
  convertWeightText,
  estimateE1RM,
  isEasyWeek,
  parseNum,
  calcDayPlannedSets,
  planDaySets,
  stepFor,
  type PreviousPerformance,
} from "./utils";

export interface LoadSuggestion {
  action: "up" | "hold" | "down" | "start" | "stalled";
  /** Empty when there is no weight to suggest, such as for bodyweight work. */
  weight: string;
  reason: string;
}

function parseRepRange(text: string): { low: number; high: number } | null {
  const nums = (text.match(/\d+/g) ?? []).map(Number).filter((n) => n > 0);
  if (nums.length === 0) return null;
  return { low: Math.min(...nums), high: Math.max(...nums) };
}

const toText = (weight: number) => String(Math.round(weight * 100) / 100);

/** What to lift next, judged from the last time this exercise was logged. */
export function suggestLoad(
  prev: PreviousPerformance | null,
  repRange: string,
  unit: Unit,
  easyWeek: boolean
): LoadSuggestion | null {
  const range = parseRepRange(repRange);
  if (!prev || !range) return null;
  const { low, high } = range;
  const working = prev.sets.filter((s) => s.kind === "working" && parseNum(s.reps) > 0);
  if (working.length === 0) return null;

  const top = Math.max(...working.map((s) => parseNum(s.weight)));
  const hitTop = prev.allWorkingDone && working.every((s) => parseNum(s.reps) >= high);
  // A blank RIR counts as having reps to spare; a logged 0 doesn't
  const toSpare = working.every((s) => s.rir.trim() === "" || parseFloat(s.rir) >= 1);

  if (top === 0) {
    return hitTop && toSpare && !easyWeek
      ? { action: "hold", weight: "", reason: "Top of the range last time. Add reps or a little weight." }
      : null;
  }

  const best = Math.max(
    ...working.filter((s) => parseNum(s.weight) === top).map((s) => parseNum(s.reps))
  );

  // The last log was for another rep range, so its weight doesn't carry over directly
  if (prev.repRange !== repRange && (best < low || best > high)) {
    const e1rm = Math.max(
      ...working.map((s) => estimateE1RM(parseNum(s.weight), parseNum(s.reps) + parseNum(s.rir)))
    );
    // Aim for the top of the range with 2 reps to spare, rounded down
    const target = e1rm / (1 + (high + 2) / 30);
    const step = stepFor(target, unit);
    return {
      action: "start",
      weight: toText(Math.max(step, Math.floor(target / step) * step)),
      reason: `Estimated from your last ${prev.repRange}-rep sets.`,
    };
  }

  const step = stepFor(top, unit);
  const hold = (reason: string): LoadSuggestion => ({ action: "hold", weight: toText(top), reason });

  if (best < low) {
    const drop = Math.max(step, Math.round((top * 0.05) / step) * step);
    return top > drop
      ? { action: "down", weight: toText(top - drop), reason: `Under ${low} reps last time.` }
      : hold(`Build up to ${low} reps first.`);
  }
  if (easyWeek) return hold("Easy week: same weight, fewer sets.");
  if (hitTop && toSpare) {
    return {
      action: "up",
      weight: toText(top + step),
      reason: `You hit ${high}+ reps on every set last time.`,
    };
  }
  if (hitTop) return hold(`Repeat until ${high} reps leaves at least 1 in reserve.`);
  if (!prev.allWorkingDone) return hold("Finish every set before adding weight.");
  return hold(`Add weight once every set reaches ${high} reps.`);
}

const STALL_WORKOUTS = 3;

/** Advice when an exercise hasn't improved over its last three normal workouts. */
export function detectStall(
  exerciseName: string,
  repRange: string,
  sessions: WorkoutSession[],
  currentId: string,
  unit: Unit
): LoadSuggestion | null {
  const key = exerciseName.trim().toLowerCase();
  const recent = sessions
    .filter((s) => s.status === "completed" && s.id !== currentId && !s.easyWeek)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .flatMap((s) => {
      const ex = s.exercises.find(
        (e) => e.name.trim().toLowerCase() === key && e.repRange === repRange
      );
      const done = ex?.sets.filter((x) => x.completed && parseNum(x.reps) > 0) ?? [];
      if (done.length === 0) return [];
      const from = s.unit ?? unit;
      return [
        {
          top: Math.max(...done.map((x) => parseNum(convertWeightText(x.weight, from, unit)))),
          e1rm: Math.max(...done.map((x) => setE1RM(x, from, unit))),
          reps: Math.max(...done.map((x) => parseNum(x.reps))),
        },
      ];
    })
    .slice(0, STALL_WORKOUTS)
    .reverse();
  if (recent.length < STALL_WORKOUTS) return null;

  // Bodyweight moves have no weight to compare, so go by reps
  const bodyweight = recent.every((r) => r.top === 0);
  if (!bodyweight && recent.some((r) => r.top === 0)) return null;
  const score = recent.map((r) => (bodyweight ? r.reps : r.e1rm));
  if (score.slice(1).some((v) => beatsRecord(v, score[0]))) return null;
  // Already eased off: give the build back up a chance
  if (recent.some((r, i) => i > 0 && r.top < recent[i - 1].top * 0.95)) return null;

  const top = recent[STALL_WORKOUTS - 1].top;
  const step = stepFor(top * 0.9, unit);
  const eased = Math.floor((top * 0.9) / step) * step;
  return {
    action: "stalled",
    weight: eased > 0 ? toText(eased) : "",
    reason: `No progress in your last ${STALL_WORKOUTS} workouts. ${
      bodyweight ? "Take an easier day" : "Ease off and build back up"
    }, or swap it.`,
  };
}

/** Moves normally done without added weight, where a blank weight is fine. */
export function isBodyweightExercise(name: string): boolean {
  return (
    /\b(body ?weight|pull-?ups?|chin-?ups?|push-?ups?|dips?|planks?|sit-?ups?|crunch(es)?|(leg|knee) raises?|(back|hyper)[ -]?extensions?|nordic)\b/i.test(
      name
    ) && !/\b(cable|machine|weighted)\b/i.test(name)
  );
}

/** A set's estimated one-rep max, in the given unit. */
export function setE1RM(set: SetEntry, from: Unit, to: Unit): number {
  return estimateE1RM(parseNum(convertWeightText(set.weight, from, to)), parseNum(set.reps));
}

/** Best estimated max for an exercise in workouts started before this one. 0 if never logged. */
export function bestE1RMBefore(
  exerciseName: string,
  sessions: WorkoutSession[],
  current: WorkoutSession,
  unit: Unit
): number {
  const key = exerciseName.trim().toLowerCase();
  let best = 0;
  for (const s of sessions) {
    if (s.id === current.id || s.startedAt >= current.startedAt) continue;
    for (const ex of s.exercises) {
      if (ex.name.trim().toLowerCase() !== key) continue;
      for (const set of ex.sets) {
        if (set.completed) best = Math.max(best, setE1RM(set, s.unit ?? unit, unit));
      }
    }
  }
  return best;
}

/** Whether a value beats a record, ignoring noise from unit conversion. */
export function beatsRecord(value: number, best: number): boolean {
  return best > 0 && value > best * 1.001;
}

export interface MuscleWeek {
  muscle: string;
  done: number;
  planned: number;
}

/**
 * Working sets logged per muscle in one week of a block, against the program.
 * Without a program (since deleted), only what was logged is known.
 */
export function getMuscleWeek(
  program: WorkoutProgram | undefined,
  cycleId: string,
  week: WeekNumber,
  sessions: WorkoutSession[]
): MuscleWeek[] {
  const rows = new Map<string, MuscleWeek>();
  const add = (muscle: string, key: "done" | "planned", count: number) => {
    if (count === 0) return;
    const row = rows.get(muscle) ?? { muscle, done: 0, planned: 0 };
    row[key] += count;
    rows.set(muscle, row);
  };
  const easy = !!program && isEasyWeek(program, week);
  for (const day of program?.days ?? []) {
    for (const { exercise, sets } of planDaySets(day, easy)) {
      add(exercise.muscleGroup, "planned", sets);
    }
  }
  for (const s of sessions) {
    if (s.cycleId !== cycleId || s.week !== week) continue;
    for (const ex of s.exercises) {
      add(ex.muscleGroup, "done", ex.sets.filter((x) => x.kind === "working" && x.completed).length);
    }
  }
  return [...rows.values()].sort((a, b) => b.planned - a.planned || b.done - a.done);
}

const WEEKS: WeekNumber[] = [1, 2, 3, 4];

export interface BlockSummary {
  /** Estimated max in the block's first and last workout with each lift, biggest gain first. */
  lifts: { name: string; from: number; to: number; change: number }[];
  muscles: MuscleWeek[];
  missed: { week: WeekNumber; days: string[] }[];
  daysDone: number;
  daysPlanned: number;
}

export function getBlockSummary(
  program: WorkoutProgram | undefined,
  cycleId: string,
  sessions: WorkoutSession[],
  unit: Unit
): BlockSummary {
  const logs = sessions
    .filter((s) => s.cycleId === cycleId && s.status === "completed")
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const byLift = new Map<string, { name: string; results: number[] }>();
  for (const s of logs) {
    for (const ex of s.exercises) {
      const best = Math.max(
        0,
        ...ex.sets.filter((x) => x.completed).map((x) => setE1RM(x, s.unit ?? unit, unit))
      );
      if (best === 0) continue;
      const key = ex.name.trim().toLowerCase();
      const lift = byLift.get(key) ?? { name: ex.name, results: [] };
      lift.results.push(best);
      byLift.set(key, lift);
    }
  }
  const lifts = [...byLift.values()]
    .filter((l) => l.results.length > 1)
    .map(({ name, results }) => {
      const from = results[0];
      const to = results[results.length - 1];
      return { name, from, to, change: ((to - from) / from) * 100 };
    })
    .sort((a, b) => b.change - a.change);

  const totals = new Map<string, MuscleWeek>();
  for (const week of WEEKS) {
    for (const row of getMuscleWeek(program, cycleId, week, logs)) {
      const total = totals.get(row.muscle) ?? { muscle: row.muscle, done: 0, planned: 0 };
      total.done += row.done;
      total.planned += row.planned;
      totals.set(row.muscle, total);
    }
  }

  const required = (program?.days ?? []).filter((d) => calcDayPlannedSets(d) > 0);
  const finished = new Set(logs.map((s) => `${s.week}:${s.dayId}`));
  const missed = WEEKS.map((week) => ({
    week,
    days: required.filter((d) => !finished.has(`${week}:${d.id}`)).map((d) => d.name),
  })).filter((m) => m.days.length > 0);
  const daysPlanned = required.length * WEEKS.length;

  return {
    lifts,
    muscles: [...totals.values()].sort((a, b) => b.planned - a.planned || b.done - a.done),
    missed,
    daysDone: daysPlanned - missed.reduce((sum, m) => sum + m.days.length, 0),
    daysPlanned,
  };
}
