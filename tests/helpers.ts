import { createInitialCycle, createSeedPrograms } from "@/lib/seed";
import type { SetEntry, WeekNumber, WorkoutProgram, WorkoutSession } from "@/lib/types";
import { createSessionFromDay } from "@/lib/utils";

export const programs = createSeedPrograms();

export function programWithEasyWeek(): WorkoutProgram {
  const found = programs.find((p) => p.weekPhases.some((w) => w.halfSets));
  if (!found) throw new Error("No starter program has an easy week.");
  return found;
}

export function cycleFor(program: WorkoutProgram) {
  return { ...createInitialCycle(program), id: "cycle_test", programId: program.id };
}

/** A finished workout for one day, `order` minutes after the others. */
export function finishedSession(
  program: WorkoutProgram,
  dayIndex: number,
  week: WeekNumber,
  order: number,
  fill: (set: SetEntry, name: string) => Partial<SetEntry> = () => ({})
): WorkoutSession {
  const at = new Date(Date.UTC(2026, 0, 1, 0, order)).toISOString();
  const s = createSessionFromDay(program, cycleFor(program), program.days[dayIndex], week, [], "kg");
  return {
    ...s,
    startedAt: at,
    updatedAt: at,
    completedAt: at,
    status: "completed",
    exercises: s.exercises.map((ex) => ({
      ...ex,
      sets: ex.sets.map((set) => ({
        ...set,
        weight: "50",
        reps: "10",
        completed: true,
        ...fill(set, ex.name),
      })),
    })),
  };
}
