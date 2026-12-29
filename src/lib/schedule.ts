import { localDate } from "./body";
import type { ProgramCycle, WeekNumber, WorkoutDay, WorkoutProgram, WorkoutSession } from "./types";
import { calcDayPlannedSets } from "./utils";

/** Monday to Friday, as Date.getDay() numbers. */
export const DEFAULT_TRAINING_DAYS = [1, 2, 3, 4, 5];

/** Usable training days from stored settings, falling back to the default. */
export function cleanTrainingDays(value: unknown): number[] {
  const days = Array.isArray(value)
    ? [...new Set(value)].filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6)
    : [];
  return days.length > 0 ? days.sort((a, b) => a - b) : DEFAULT_TRAINING_DAYS;
}

export interface PlannedWorkout {
  week: WeekNumber;
  day: WorkoutDay;
}

export interface ScheduleDay {
  date: string;
  /** 0 is Sunday. */
  weekday: number;
  /** "due" is today's or an upcoming workout; "unlogged" is a training day before the block began. */
  status: "done" | "due" | "missed" | "unlogged" | "rest";
  /** The workout planned for a due day. */
  workout?: PlannedWorkout;
  /** What was logged on a done day. */
  logged: string[];
}

export interface Schedule {
  /** Monday to Sunday of the current week. */
  days: ScheduleDay[];
  today: ScheduleDay;
  /** The next workout after today. */
  next: ScheduleDay | null;
  /** Today's workout has been started. */
  started: boolean;
  /** Every workout in the block is logged. */
  blockDone: boolean;
}

// Noon keeps day arithmetic clear of clock changes
const toDate = (date: string) => new Date(`${date}T12:00:00`);

export function addDays(date: string, count: number): string {
  const d = toDate(date);
  d.setDate(d.getDate() + count);
  return localDate(d);
}

function shiftIso(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

const daysBetween = (from: string, to: string) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86400000);

/** Move a workout to the day it was really done, keeping its time and length. */
export function moveSessionTo(session: WorkoutSession, date: string): WorkoutSession {
  const days = daysBetween(localDate(new Date(session.startedAt)), date);
  return {
    ...session,
    startedAt: shiftIso(session.startedAt, days),
    completedAt: session.completedAt && shiftIso(session.completedAt, days),
    updatedAt: new Date().toISOString(),
  };
}

/** Finish time for a workout: on its own day when it was logged for an earlier one. */
export function finishTime(startedAt: string, now: Date): string {
  const days = daysBetween(localDate(now), localDate(new Date(startedAt)));
  const onItsDay = shiftIso(now.toISOString(), days);
  // Before the start means it simply ran past midnight
  return onItsDay >= startedAt ? onItsDay : now.toISOString();
}

function mondayOf(date: string): string {
  return addDays(date, -((toDate(date).getDay() + 6) % 7));
}

const keyOf = (week: number, dayId: string) => `${week}:${dayId}`;

/**
 * Lay the block's unlogged workouts, in program order, onto the training days from today on.
 * Nothing is tied to a date, so a missed workout simply stays next in line.
 */
export function buildSchedule(
  program: WorkoutProgram,
  cycle: ProgramCycle,
  sessions: WorkoutSession[],
  trainingDays: number[],
  today: string
): Schedule {
  const inBlock = sessions.filter((s) => s.cycleId === cycle.id);
  const days = program.days.filter((d) => calcDayPlannedSets(d) > 0);
  const order: PlannedWorkout[] = ([1, 2, 3, 4] as WeekNumber[]).flatMap((week) =>
    days.map((day) => ({ week, day }))
  );

  // The day each workout was first done
  const doneOn = new Map<string, string>();
  const loggedOn = new Map<string, string[]>();
  for (const s of inBlock) {
    if (s.status !== "completed") continue;
    const date = localDate(new Date(s.startedAt));
    loggedOn.set(date, [...(loggedOn.get(date) ?? []), s.dayName]);
    const key = keyOf(s.week, s.dayId);
    const first = doneOn.get(key);
    if (!first || date < first) doneOn.set(key, date);
  }

  // A workout begun today comes first, even out of order
  const active = inBlock.find(
    (s) =>
      s.status === "in_progress" &&
      localDate(new Date(s.startedAt)) === today &&
      s.exercises.some((ex) => ex.sets.some((set) => set.completed)) &&
      !doneOn.has(keyOf(s.week, s.dayId))
  );

  /** The workout for a date, given when others were or will be done. */
  const pick = (date: string, taken: Map<string, string>): PlannedWorkout | undefined => {
    const item = order.find((o) => {
      const at = taken.get(keyOf(o.week, o.day.id));
      return at === undefined || at >= date;
    });
    if (!item) return undefined;
    const startOf = (week: number) =>
      days
        .map((d) => taken.get(keyOf(week, d.id)))
        .filter((at): at is string => at !== undefined && at < date)
        .sort()[0];
    // Spare days stay free: two program weeks don't start in the same calendar week
    const previous = startOf(item.week) ? undefined : startOf(item.week - 1);
    return previous && mondayOf(previous) === mondayOf(date) ? undefined : item;
  };

  const planned = new Map(doneOn);
  const started = localDate(new Date(cycle.startDate));
  const layOut = (date: string): ScheduleDay => {
    const weekday = toDate(date).getDay();
    const logged = loggedOn.get(date) ?? [];
    const base = { date, weekday, logged };
    const isToday = date === today;
    if (isToday && active) {
      const day = days.find((d) => d.id === active.dayId);
      if (day) {
        planned.set(keyOf(active.week, day.id), date);
        return { ...base, status: "due", workout: { week: active.week, day } };
      }
    }
    if (logged.length > 0) return { ...base, status: "done" };
    if (!trainingDays.includes(weekday)) return { ...base, status: "rest" };
    if (date < started) return { ...base, status: "unlogged" };
    if (date < today) return { ...base, status: pick(date, doneOn) ? "missed" : "rest" };
    const workout = pick(date, planned);
    if (!workout) return { ...base, status: "rest" };
    planned.set(keyOf(workout.week, workout.day.id), date);
    return { ...base, status: "due", workout };
  };

  const monday = mondayOf(today);
  // Two weeks is enough to reach the next workout from any day
  const all = Array.from({ length: 14 }, (_, i) => layOut(addDays(monday, i)));
  const todayRow = all.find((d) => d.date === today)!;
  return {
    days: all.slice(0, 7),
    today: todayRow,
    next: all.find((d) => d.date > today && d.status === "due") ?? null,
    started: !!active,
    blockDone: order.length > 0 && order.every((o) => doneOn.has(keyOf(o.week, o.day.id))),
  };
}
