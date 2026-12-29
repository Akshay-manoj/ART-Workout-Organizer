import { describe, expect, it } from "vitest";
import {
  beatsRecord,
  bestE1RMBefore,
  detectStall,
  getBlockSummary,
  isBodyweightExercise,
  suggestLoad,
} from "@/lib/progression";
import type { SetEntry } from "@/lib/types";
import type { PreviousPerformance } from "@/lib/utils";
import { finishedSession, programs } from "./helpers";

type Row = [weight: string, reps: string, rir?: string];

function prev(rows: Row[], extra: Partial<PreviousPerformance> = {}): PreviousPerformance {
  return {
    date: "2026-01-01",
    summary: "",
    repRange: "5–8",
    allWorkingDone: true,
    sets: rows.map(
      ([weight, reps, rir = ""], i): SetEntry => ({
        id: `${i}`, label: `${i + 1}`, kind: "working", round: i + 1, targetReps: "",
        weight, reps, rir, restSeconds: 0, completed: true,
      })
    ),
    ...extra,
  };
}
const next = (rows: Row[], extra?: Partial<PreviousPerformance>, easy = false) =>
  suggestLoad(prev(rows, extra), "5–8", "kg", easy);

describe("weight suggestions", () => {
  it("go up when every set hits the top of the range", () => {
    expect(next([["15", "12"], ["20", "10"], ["20", "10"]])).toMatchObject({ action: "up", weight: "22.5" });
    expect(next([["20", "8", "2"], ["20", "8", "3+"]])).toMatchObject({ action: "up", weight: "22.5" });
  });
  it("use smaller steps for light weights and 5 lb steps in pounds", () => {
    expect(next([["6", "8"]])).toMatchObject({ weight: "7" });
    expect(suggestLoad(prev([["100", "8"]]), "5–8", "lb", false)).toMatchObject({ weight: "105" });
  });
  it("keep quarter-kilo weights exact", () => {
    expect(next([["21.25", "8"]])).toMatchObject({ weight: "23.75" });
  });
  it("hold when nothing was left in reserve, a set fell short or sets were skipped", () => {
    expect(next([["20", "8", "0"]])).toMatchObject({ action: "hold", weight: "20" });
    expect(next([["20", "8"], ["20", "6"]])).toMatchObject({ action: "hold" });
    expect(next([["20", "8"], ["20", "4"]])).toMatchObject({ action: "hold" });
    expect(next([["20", "8"]], { allWorkingDone: false })).toMatchObject({ action: "hold" });
  });
  it("go down when the range was missed", () => {
    expect(next([["20", "4"], ["20", "3"]])).toMatchObject({ action: "down", weight: "17.5" });
    expect(next([["100", "3"]])).toMatchObject({ action: "down", weight: "95" });
    expect(next([["1", "3"]])).toMatchObject({ action: "hold", weight: "1" });
  });
  it("never go up in an easy week", () => {
    expect(next([["20", "8"]], {}, true)).toMatchObject({ action: "hold", weight: "20" });
  });
  it("estimate a new weight when the rep range changed", () => {
    const s = suggestLoad(prev([["100", "5"]]), "12–15", "kg", false);
    expect(s).toMatchObject({ action: "start", weight: "72.5" });
  });
  it("say nothing without usable history", () => {
    expect(suggestLoad(null, "5–8", "kg", false)).toBeNull();
    expect(suggestLoad(prev([["20", "8"]]), "AMRAP", "kg", false)).toBeNull();
    expect(next([["", "6"]])).toBeNull();
  });
});

it("tells bodyweight moves from loaded ones", () => {
  for (const n of ["Hanging Knee Raise", "Bodyweight Dips", "Close-Grip Push-Up", "Plank"]) {
    expect(isBodyweightExercise(n), n).toBe(true);
  }
  for (const n of ["Cable Crunch", "Dip Machine", "Weighted Pull-Up", "Barbell Bench Press", "Lateral Raise"]) {
    expect(isBodyweightExercise(n), n).toBe(false);
  }
});

describe("records", () => {
  const program = programs[0];
  const old = finishedSession(program, 0, 1, 0);
  const now = finishedSession(program, 0, 2, 10);
  const later = finishedSession(program, 0, 3, 20, () => ({ weight: "90" }));
  const name = old.exercises[0].name;

  it("compare with earlier workouts only", () => {
    const best = bestE1RMBefore(name, [old, now, later], now, "kg");
    expect(best).toBeCloseTo(50 * (1 + 10 / 30));
    expect(beatsRecord(best, best)).toBe(false);
    expect(beatsRecord(best + 1, best)).toBe(true);
  });
  it("don't fire the first time an exercise is logged", () => {
    expect(beatsRecord(100, bestE1RMBefore(name, [old], old, "kg"))).toBe(false);
  });
});

describe("stall warning", () => {
  const program = programs[0];
  const { name, repRange } = finishedSession(program, 0, 1, 0).exercises[0];
  const run = (rows: [string, string][], extra = {}) =>
    detectStall(
      name,
      repRange,
      rows.map(([weight, reps], i) => ({
        ...finishedSession(program, 0, 1, i * 10, () => ({ weight, reps })),
        ...extra,
      })),
      "current",
      "kg"
    );

  it("appears after three workouts without progress", () => {
    expect(run([["50", "6"], ["50", "6"]])).toBeNull();
    expect(run([["50", "6"], ["50", "6"], ["50", "5"]])).toMatchObject({ action: "stalled", weight: "45" });
  });
  it("stays away while reps or weight are improving", () => {
    expect(run([["50", "6"], ["50", "7"], ["50", "7"]])).toBeNull();
    expect(run([["50", "6"], ["50", "6"], ["52.5", "6"]])).toBeNull();
  });
  it("doesn't repeat right after easing off", () => {
    expect(run([["50", "6"], ["50", "6"], ["50", "6"], ["45", "6"]])).toBeNull();
    expect(run([["50", "6"], ["45", "6"], ["47.5", "6"]])).toBeNull();
  });
  it("ignores easy weeks", () => {
    expect(run([["50", "6"], ["50", "6"], ["50", "6"]], { easyWeek: true })).toBeNull();
  });
  it("goes by reps for bodyweight moves", () => {
    expect(run([["", "10"], ["", "10"], ["", "10"]])).toMatchObject({ action: "stalled", weight: "" });
    expect(run([["", "10"], ["", "11"], ["", "12"]])).toBeNull();
  });
});

describe("block summary", () => {
  const program = programs[0];
  const n = program.days.length;
  const week = (w: 1 | 2 | 3 | 4) =>
    program.days.map((_, i) =>
      finishedSession(program, i, w, w * 100 + i, () => ({ weight: String(50 + (w - 1) * 5) }))
    );

  it("reports strength, sets and missed days", () => {
    const logs = [...week(1), ...week(2), ...week(3), ...week(4).slice(1)];
    const s = getBlockSummary(program, "cycle_test", logs, "kg");
    expect([s.daysDone, s.daysPlanned]).toEqual([n * 4 - 1, n * 4]);
    expect(s.missed).toEqual([{ week: 4, days: [program.days[0].name] }]);
    expect(Math.max(...s.lifts.map((l) => l.change))).toBeCloseTo(30);
    expect(s.muscles.some((m) => m.done < m.planned)).toBe(true);
    expect(s.muscles.every((m) => m.done > 0)).toBe(true);
  });
  it("still works when the program was deleted", () => {
    const s = getBlockSummary(undefined, "cycle_test", week(1), "kg");
    expect(s.daysPlanned).toBe(0);
    expect(s.muscles.every((m) => m.done > 0 && m.planned === 0)).toBe(true);
  });
});
