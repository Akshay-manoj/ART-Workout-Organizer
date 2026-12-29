import { describe, expect, it } from "vitest";
import { getMuscleWeek } from "@/lib/progression";
import type { WeekNumber } from "@/lib/types";
import { createSessionFromDay, getCycleProgress, getRirTarget } from "@/lib/utils";
import { cycleFor, finishedSession, programs, programWithEasyWeek } from "./helpers";

describe("week completion", () => {
  const program = programs[0];
  // Started today, so the 28-day rule doesn't apply
  const cycle = { ...cycleFor(program), startDate: new Date().toISOString() };
  const week = (w: WeekNumber) => program.days.map((_, i) => finishedSession(program, i, w, i));

  it("needs every training day", () => {
    const all = week(1);
    expect(getCycleProgress(cycle, program, all.slice(1)).completedWeeks).toEqual([]);
    expect(getCycleProgress(cycle, program, all).completedWeeks).toEqual([1]);
  });

  it("doesn't count a repeated day or an unfinished workout", () => {
    const all = week(1);
    const last = all.length - 1;
    expect(
      getCycleProgress(cycle, program, [...all.slice(0, last), { ...all[0], id: "again" }])
        .completedWeeks
    ).toEqual([]);
    expect(
      getCycleProgress(cycle, program, [
        ...all.slice(0, last),
        { ...all[last], status: "in_progress" },
      ]).completedWeeks
    ).toEqual([]);
  });

  it("completes the block after four full weeks", () => {
    const three = [...week(1), ...week(2), ...week(3)];
    expect(getCycleProgress(cycle, program, three).isComplete).toBe(false);
    expect(getCycleProgress(cycle, program, [...three, ...week(4)]).isComplete).toBe(true);
  });
});

describe("easy weeks", () => {
  const program = programWithEasyWeek();
  const total = (week: WeekNumber) =>
    getMuscleWeek(program, "none", week, []).reduce((sum, r) => sum + r.planned, 0);

  it("plan about half the sets", () => {
    const ratio = total(1) / total(2);
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.65);
  });

  it("have no drops or rest-pause, and at least one set of everything", () => {
    for (const day of program.days) {
      const s = createSessionFromDay(program, cycleFor(program), day, 1, [], "kg");
      for (const ex of s.exercises) {
        expect(ex.sets.length).toBeGreaterThan(0);
        expect(ex.sets.every((x) => x.kind === "working")).toBe(true);
      }
    }
  });

  it("don't wipe drop-set weights for the week after", () => {
    const dayIndex = program.days.findIndex((d) => d.groups.some((g) => g.technique === "drop"));
    expect(dayIndex).toBeGreaterThanOrEqual(0);
    const before = finishedSession(program, dayIndex, 4, 0, (s) =>
      s.kind === "drop" ? { weight: "35" } : {}
    );
    const easy = finishedSession(program, dayIndex, 1, 10, () => ({ weight: "45" }));
    const next = createSessionFromDay(
      program, cycleFor(program), program.days[dayIndex], 2, [before, easy], "kg"
    );
    const sets = next.exercises.flatMap((e) => e.sets);
    const drops = sets.filter((s) => s.kind === "drop");
    expect(drops.length).toBeGreaterThan(0);
    expect(drops.every((s) => s.weight === "35")).toBe(true);
    // Everything else follows the most recent workout
    expect(sets.filter((s) => s.kind === "working").every((s) => s.weight === "45")).toBe(true);
  });
});

describe("weekly sets per muscle", () => {
  it("counts completed working sets for that week and block only", () => {
    const program = programs[0];
    const plan = getMuscleWeek(program, "cycle_test", 1, []);
    const logs = program.days.map((_, i) => finishedSession(program, i, 1, i));
    const rows = getMuscleWeek(program, "cycle_test", 1, logs);
    expect(rows.every((r) => r.done === r.planned)).toBe(true);
    expect(rows.map((r) => r.planned)).toEqual(plan.map((r) => r.planned));
    expect(getMuscleWeek(program, "cycle_test", 2, logs).every((r) => r.done === 0)).toBe(true);
    expect(getMuscleWeek(program, "other", 1, logs).every((r) => r.done === 0)).toBe(true);
  });
});

describe("remembered swaps", () => {
  const program = programs[0];
  const day = program.days[0];
  const ex = day.groups[0].exercises[0];
  const start = (from: string) =>
    createSessionFromDay(program, cycleFor(program), day, 1, [], "kg", {
      [ex.id]: { from, to: "Machine Press" },
    }).exercises[0];

  it("replace the exercise and keep the original name", () => {
    expect(start(ex.name)).toMatchObject({ name: "Machine Press", swappedFrom: ex.name });
  });
  it("are ignored once the program has a different exercise there", () => {
    expect(start("Something Else").name).toBe(ex.name);
  });
});

it("keeps heavy lifts at 1–2 RIR in all-out weeks", () => {
  const phase = { ...programs[0].weekPhases[3], rirTarget: "0–1 RIR" };
  expect(getRirTarget(phase, true)).toBe("1–2 RIR");
  expect(getRirTarget(phase, false)).toBe("0–1 RIR");
});
