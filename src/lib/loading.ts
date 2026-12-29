import type { Unit } from "./types";
import { parseNum, stepFor } from "./utils";

export const BAR_OPTIONS: Record<Unit, number[]> = { kg: [20, 15, 10], lb: [45, 35, 25] };
const PLATES: Record<Unit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

/** Exercises loaded with plates on a bar. */
export function isBarbellExercise(name: string): boolean {
  return (
    /\b(barbell|ez[- ]?bar|deadlift|(back|front) squat|pendlay|bench press|overhead press|good morning)\b/i.test(
      name
    ) && !/\b(dumbbell|db|machine|smith|cable|trap|kettlebell|goblet)\b/i.test(name)
  );
}

export function defaultBar(name: string, unit: Unit): number {
  const options = BAR_OPTIONS[unit];
  return /\bez[- ]?bar\b/i.test(name) ? options[2] : options[0];
}

export interface PlateLoad {
  perSide: number;
  /** Plates for one side, heaviest first. */
  plates: number[];
  /** What the bar really weighs loaded; differs when plates can't make the exact weight. */
  total: number;
}

/** Plates for a total weight including the bar. Null if it is lighter than the bar. */
export function loadPlates(total: number, bar: number, unit: Unit): PlateLoad | null {
  if (total < bar) return null;
  // Whole hundredths, so 1.25s add up exactly
  let left = Math.round(((total - bar) / 2) * 100);
  const plates: number[] = [];
  for (const plate of PLATES[unit]) {
    while (left >= plate * 100) {
      plates.push(plate);
      left -= plate * 100;
    }
  }
  const perSide = plates.reduce((sum, p) => sum + p, 0);
  return { perSide, plates, total: bar + perSide * 2 };
}

export interface WarmupSet {
  weight: number;
  reps: number;
}

/** Lighter sets before the working weight. A bar can't go below its own weight. */
export function warmupSets(working: string, unit: Unit, bar: number | null): WarmupSet[] {
  const target = parseNum(working);
  const sets: WarmupSet[] = [];
  for (const [share, reps] of [
    [0.4, 10],
    [0.6, 5],
    [0.8, 3],
  ]) {
    const raw = target * share;
    const step = stepFor(raw, unit);
    const weight = Math.max(bar ?? step, Math.round(raw / step) * step);
    if (weight < target && !sets.some((s) => s.weight === weight)) sets.push({ weight, reps });
  }
  return sets;
}
