// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ScheduleCard } from "@/components/ScheduleCard";
import {
  addDays, buildSchedule, cleanTrainingDays, DEFAULT_TRAINING_DAYS, finishTime, moveSessionTo,
} from "@/lib/schedule";
import type { WeekNumber, WorkoutSession } from "@/lib/types";
import { cycleFor, finishedSession, programs } from "./helpers";

const MONDAY = "2026-06-01";
const MON_SAT = [1, 2, 3, 4, 5, 6];
const at = (date: string, hour = 18) => new Date(`${date}T${String(hour).padStart(2, "0")}:00:00`).toISOString();
const days = (count: number) => {
  const base = programs[0];
  const list = Array.from({ length: count }, (_, i) => ({
    ...base.days[i % base.days.length], id: `d${i + 1}`, name: `Day ${i + 1}`,
  }));
  return { ...base, days: list };
};
const six = days(6);
const five = days(5);
const cycle = { ...cycleFor(six), startDate: at(MONDAY, 6) };

/** Log program day `n` of a week on a date. */
const log = (program: typeof six, week: WeekNumber, n: number, date: string): WorkoutSession => ({
  ...finishedSession(program, n - 1, week, 0), id: `${week}-${n}-${date}`, startedAt: at(date), completedAt: at(date, 19),
});
const plan = (program: typeof six, logs: WorkoutSession[], today: string, training = MON_SAT) =>
  buildSchedule(program, cycle, logs, training, today);
/** The week in short: name for due, + done, ! missed, - rest. */
const short = (s: ReturnType<typeof plan>) =>
  s.days.map((d) =>
    d.status === "due" ? `${d.workout!.week}.${d.workout!.day.id}` : { done: "+", missed: "!", unlogged: "?", rest: "-" }[d.status]
  ).join(" ");

describe("weekly schedule", () => {
  it("puts six workouts on Monday to Saturday", () => {
    expect(short(plan(six, [], MONDAY))).toBe("1.d1 1.d2 1.d3 1.d4 1.d5 1.d6 -");
  });

  it("moves a missed workout forward instead of skipping it", () => {
    const s = plan(six, [log(six, 1, 1, MONDAY)], "2026-06-03"); // Tuesday missed
    expect(short(s)).toBe("+ ! 1.d2 1.d3 1.d4 1.d5 -");
    // The leftover workout opens next week, then week 2 follows
    const later = plan(six, [
      log(six, 1, 1, MONDAY), log(six, 1, 2, "2026-06-03"), log(six, 1, 3, "2026-06-04"),
      log(six, 1, 4, "2026-06-05"), log(six, 1, 5, "2026-06-06"),
    ], "2026-06-08");
    expect(short(later)).toBe("1.d6 2.d1 2.d2 2.d3 2.d4 2.d5 -");
  });

  it("leaves spare days free, and doesn't call them missed", () => {
    expect(short(plan(five, [], MONDAY))).toBe("1.d1 1.d2 1.d3 1.d4 1.d5 - -");
    const logs = [1, 2, 3, 4, 5].map((n) => log(five, 1, n, addDays(MONDAY, n - 1)));
    const sunday = plan(five, logs, "2026-06-07");
    expect(short(sunday)).toBe("+ + + + + - -");
    expect(sunday.next).toMatchObject({ date: "2026-06-08", workout: { week: 2 } });
  });

  it("uses a spare day to catch up", () => {
    expect(short(plan(five, [log(five, 1, 1, MONDAY)], "2026-06-03"))).toBe("+ ! 1.d2 1.d3 1.d4 1.d5 -");
  });

  it("shows the next workout after today's is done, and workouts done on rest days", () => {
    const s = plan(six, [log(six, 1, 1, MONDAY)], MONDAY);
    expect(s.today.status).toBe("done");
    expect(s.next).toMatchObject({ date: "2026-06-02", workout: { day: { id: "d2" } } });
    expect(plan(six, [log(six, 1, 1, "2026-06-07")], "2026-06-07").today.status).toBe("done");
  });

  it("puts a workout started today first, and doesn't plan it twice", () => {
    const started = { ...log(six, 1, 3, MONDAY), status: "in_progress" as const, completedAt: undefined };
    const s = plan(six, [started], MONDAY);
    expect(s.started).toBe(true);
    expect(short(s)).toBe("1.d3 1.d1 1.d2 1.d4 1.d5 1.d6 -");
  });

  it("follows other training days and ignores days before the block began", () => {
    expect(short(plan(six, [], "2026-06-01", [1, 3, 5]))).toBe("1.d1 - 1.d2 - 1.d3 - -");
    const midweek = { ...cycle, startDate: at("2026-06-03") };
    expect(short(buildSchedule(six, midweek, [], MON_SAT, "2026-06-04"))).toBe("? ? ! 1.d1 1.d2 1.d3 -");
  });

  it("rests on Saturday and Sunday by default", () => {
    expect(short(plan(five, [], MONDAY, DEFAULT_TRAINING_DAYS))).toBe("1.d1 1.d2 1.d3 1.d4 1.d5 - -");
    // A sixth workout opens the next week
    const logs = [1, 2, 3, 4, 5].map((n) => log(six, 1, n, addDays(MONDAY, n - 1)));
    expect(short(plan(six, logs, "2026-06-08", DEFAULT_TRAINING_DAYS))).toBe("1.d6 2.d1 2.d2 2.d3 2.d4 - -");
  });

  it("counts a workout dated to before the block was opened", () => {
    const tuesday = "2026-06-02";
    const late = { ...cycle, startDate: at(tuesday) };
    const build = (logs: WorkoutSession[]) =>
      short(buildSchedule(five, late, logs, DEFAULT_TRAINING_DAYS, tuesday));
    const push = log(five, 1, 1, tuesday);
    expect(build([])).toBe("? 1.d1 1.d2 1.d3 1.d4 - -");
    expect(build([moveSessionTo(push, MONDAY)])).toBe("+ 1.d2 1.d3 1.d4 1.d5 - -");
  });

  it("keeps the time and length of a moved workout", () => {
    const moved = moveSessionTo(log(five, 1, 1, "2026-06-02"), MONDAY);
    expect([moved.startedAt, moved.completedAt]).toEqual([at(MONDAY), at(MONDAY, 19)]);
    expect(finishTime(at(MONDAY, 9), new Date(at("2026-06-02", 10)))).toBe(at(MONDAY, 10));
    // Ran past midnight
    expect(finishTime(at(MONDAY, 23), new Date(at("2026-06-02", 0)))).toBe(at("2026-06-02", 0));
  });

  it("knows when the block is finished", () => {
    const logs = ([1, 2, 3, 4] as WeekNumber[]).flatMap((w) =>
      [1, 2, 3, 4, 5, 6].map((n) => log(six, w, n, addDays(MONDAY, (w - 1) * 7 + n - 1)))
    );
    expect(plan(six, logs, "2026-06-28")).toMatchObject({ blockDone: true, next: null });
    expect(plan(six, logs.slice(1), "2026-06-28").blockDone).toBe(false);
  });

  it("works across clock changes and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  });

  it("repairs bad stored days", () => {
    expect(cleanTrainingDays([5, 1, 1, 9, "2"])).toEqual([1, 5]);
    expect(cleanTrainingDays([])).toEqual(DEFAULT_TRAINING_DAYS);
    expect(cleanTrainingDays(undefined)).toEqual(DEFAULT_TRAINING_DAYS);
  });
});

describe("schedule card", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date(`${MONDAY}T09:00:00`) }));
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const show = (sessions: WorkoutSession[], trainingDays = MON_SAT) => {
    const open = vi.fn();
    const change = vi.fn();
    render(
      <ScheduleCard
        program={six} cycle={cycle} sessions={sessions} trainingDays={trainingDays}
        openWeek={2} openDayId="d1" onOpenWorkout={open} onChangeTrainingDays={change} onOpenPlan={vi.fn()}
      />
    );
    return { open, change };
  };

  it("opens today's workout", () => {
    const { open } = show([]);
    expect(screen.getByText("Today: Day 1")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(open).toHaveBeenCalledWith(1, "d1");
  });

  it("shows what's next on a rest day", () => {
    show([], [2, 4]);
    expect(screen.getByText("Rest day")).toBeTruthy();
    expect(screen.getByText("Next: Day 1, tomorrow")).toBeTruthy();
  });

  it("changes training days but always keeps one", () => {
    const { change } = show([], [1]);
    fireEvent.click(screen.getByLabelText("Show this week's workouts"));
    fireEvent.click(screen.getByLabelText("Train on Monday"));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Train on Friday"));
    expect(change).toHaveBeenCalledWith([1, 5]);
  });
});
