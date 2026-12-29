import type {
  CardioEffort,
  CardioLog,
  CardioPlan,
  WeekNumber,
  WorkoutDay,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import { isEasyWeek, parseNum } from "./utils";

export const CARDIO_TYPES = [
  "Incline Walk",
  "Outdoor Walk",
  "Stationary Bike",
  "Elliptical",
  "Rowing Machine",
  "Stair Climber",
  "Run",
  "Swim",
];

export const EFFORT_META: Record<CardioEffort, { label: string; hint: string }> = {
  easy: { label: "Easy", hint: "You can hold a conversation." },
  moderate: { label: "Moderate", hint: "You can only speak in short sentences." },
  intervals: { label: "Intervals", hint: "Short hard bursts with easy recovery between them." },
};

export const DEFAULT_CARDIO: CardioPlan = { type: "Incline Walk", minutes: 20, effort: "easy" };

/** The day's cardio for a week. Easy weeks drop intervals to a steady, easy pace. */
export function planCardio(day: WorkoutDay, easyWeek: boolean): CardioPlan | undefined {
  if (!day.cardio) return undefined;
  if (!easyWeek || day.cardio.effort !== "intervals") return day.cardio;
  return {
    ...day.cardio,
    effort: "easy",
    notes: "Easy week: keep a steady pace, no intervals.",
  };
}

export function createCardioLog(plan: CardioPlan): CardioLog {
  return {
    type: plan.type,
    targetMinutes: plan.minutes,
    effort: plan.effort,
    notes: plan.notes,
    minutes: "",
    completed: false,
  };
}

export function cardioMinutes(session: WorkoutSession): number {
  return session.cardio?.completed ? parseNum(session.cardio.minutes) : 0;
}

/** Cardio minutes logged against the plan for one week of a block. */
export function getCardioWeek(
  program: WorkoutProgram,
  cycleId: string,
  week: WeekNumber,
  sessions: WorkoutSession[]
): { done: number; planned: number } {
  const easy = isEasyWeek(program, week);
  return {
    planned: program.days.reduce((sum, d) => sum + (planCardio(d, easy)?.minutes ?? 0), 0),
    done: sessions
      .filter((s) => s.cycleId === cycleId && s.week === week && s.status === "completed")
      .reduce((sum, s) => sum + cardioMinutes(s), 0),
  };
}
