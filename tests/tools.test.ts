import { describe, expect, it } from "vitest";
import { bodyValue, mergeMeasurement } from "@/lib/body";
import { defaultBar, isBarbellExercise, loadPlates, warmupSets } from "@/lib/loading";

describe("plate calculator", () => {
  it("splits the weight per side", () => {
    expect(loadPlates(60, 20, "kg")).toEqual({ perSide: 20, plates: [20], total: 60 });
    expect(loadPlates(102.5, 20, "kg")?.plates).toEqual([25, 15, 1.25]);
    expect(loadPlates(225, 45, "lb")?.plates).toEqual([45, 45]);
    expect(loadPlates(20, 20, "kg")).toEqual({ perSide: 0, plates: [], total: 20 });
  });
  it("goes to the closest weight below, and refuses less than the bar", () => {
    expect(loadPlates(61, 20, "kg")?.total).toBe(60);
    expect(loadPlates(15, 20, "kg")).toBeNull();
  });
  it("knows which exercises use a bar", () => {
    for (const n of ["Barbell Bench Press", "Romanian Deadlift", "Front Squat", "EZ-Bar Curl", "Pendlay Row"]) {
      expect(isBarbellExercise(n), n).toBe(true);
    }
    for (const n of ["Dumbbell Bench Press", "Hack Squat", "Trap Bar Deadlift", "Straight Bar Pushdown", "Leg Press"]) {
      expect(isBarbellExercise(n), n).toBe(false);
    }
    expect(defaultBar("EZ-Bar Curl", "kg")).toBe(10);
  });
});

describe("warm-ups", () => {
  it("build up at about 40, 60 and 80%", () => {
    expect(warmupSets("100", "kg", 20)).toEqual([
      { weight: 40, reps: 10 }, { weight: 60, reps: 5 }, { weight: 80, reps: 3 },
    ]);
  });
  it("never go under the bar or up to the working weight", () => {
    expect(warmupSets("30", "kg", 20)).toEqual([{ weight: 20, reps: 10 }, { weight: 25, reps: 3 }]);
    expect(warmupSets("20", "kg", 20)).toEqual([]);
    expect(warmupSets("", "kg", null)).toEqual([]);
  });
});

describe("measurements", () => {
  const first = mergeMeasurement(undefined, "2026-06-01", "kg", { weight: 80, waist: 81.3 });
  it("convert between units", () => {
    expect(bodyValue(first, "weight", "lb")).toBe(176.4);
    expect(bodyValue(first, "waist", "lb")).toBe(32);
    expect(bodyValue(first, "arms", "lb")).toBeUndefined();
  });
  it("add to the same day instead of replacing it", () => {
    const next = mergeMeasurement(first, "2026-06-01", "kg", { weight: 79.5, arms: 36 });
    expect(next.id).toBe(first.id);
    expect(next.values).toEqual({ weight: 79.5, waist: 81.3, arms: 36 });
  });
});
