// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlockSummaryCard } from "@/components/BlockSummaryCard";
import { BodyPanel } from "@/components/BodyPanel";
import { ProgressView } from "@/components/ProgressView";
import { WorkoutView } from "@/components/WorkoutView";
import type { ExercisePref, WorkoutSession } from "@/lib/types";
import { createSessionFromDay } from "@/lib/utils";
import { cycleFor, finishedSession, programs } from "./helpers";

const program = programs[0];
const cycle = cycleFor(program);
const day = program.days[0];
const first = day.groups[0].exercises[0];
const name = first.name;

const onRest = vi.fn();
const onSwap = vi.fn();
const onRecord = vi.fn();
let current: WorkoutSession;

function Screen({ history }: { history: WorkoutSession[] }) {
  const [session, setSession] = useState(() =>
    createSessionFromDay(program, cycle, day, 2, history, "kg")
  );
  const [prefs, setPrefs] = useState<Record<string, ExercisePref>>({});
  useEffect(() => {
    current = session;
  }, [session]);
  return (
    <WorkoutView
      program={program} cycle={cycle} selectedWeek={2} selectedDay={day}
      activeSession={session} allSessions={[session, ...history]} unit="kg" completedWeeks={[]}
      onSelectWeek={vi.fn()} onSelectDay={vi.fn()} onUpdateSession={setSession}
      onFinishSession={vi.fn()} onStartFreshSession={vi.fn()} onTriggerRest={onRest}
      onRememberSwap={onSwap} onNewRecord={onRecord}
      exercisePrefs={prefs} onChangePref={(n, p) => setPrefs({ ...prefs, [n.toLowerCase()]: p })}
    />
  );
}

const field = (what: string) => screen.getByLabelText(`${name} set 1 ${what}`) as HTMLInputElement;
const tick = () => fireEvent.click(screen.getAllByLabelText("Mark set 1 complete")[0]);
const type = (what: string, value: string) =>
  fireEvent.change(field(what), { target: { value } });
const firstSet = () => current.exercises[0].sets[0];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("finishing a set", () => {
  it("asks for the weight, then the reps, before it counts", () => {
    render(<Screen history={[]} />);
    tick();
    expect(screen.getByRole("alert").textContent).toContain("Enter the weight");
    expect(document.activeElement).toBe(field("weight"));
    type("weight", "0"); // bodyweight is fine once stated
    tick();
    expect(screen.getByRole("alert").textContent).toContain("Enter your reps");
    expect(document.activeElement).toBe(field("reps"));
    expect(firstSet().completed).toBe(false);
    expect(onRest).not.toHaveBeenCalled();

    type("reps", "8");
    tick();
    expect(firstSet().completed).toBe(true);
    expect(onRest).toHaveBeenCalledOnce();
  });

  it("offers one-tap RIR afterwards", () => {
    render(<Screen history={[]} />);
    type("weight", "20");
    type("reps", "8");
    tick();
    fireEvent.click(screen.getByRole("button", { name: "3+" }));
    expect(firstSet().rir).toBe("3+");
    expect(screen.queryByText(/How many more reps/)).toBeNull();
  });

  it("stops counting a set whose reps are cleared", () => {
    render(<Screen history={[]} />);
    type("weight", "20");
    type("reps", "8");
    tick();
    type("reps", "");
    fireEvent.blur(field("reps"));
    expect(firstSet().completed).toBe(false);
  });
});

describe("with last week's workout", () => {
  const history = [finishedSession(program, 0, 1, 0, () => ({ weight: "20", reps: "30" }))];

  it("loads the suggested weight in one tap", () => {
    render(<Screen history={history} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Use 22.5 kg" })[0]);
    const working = current.exercises[0].sets.filter((s) => s.kind === "working");
    expect(working.every((s) => s.weight === "22.5" && s.reps === "")).toBe(true);
  });

  it("announces a new record, but not a repeat", () => {
    render(<Screen history={history} />);
    tick();
    expect(onRecord).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByLabelText("Mark set 1 incomplete")[0]);
    type("weight", "25");
    tick();
    expect(onRecord).toHaveBeenCalledOnce();
    expect(screen.getAllByLabelText("New record")).toHaveLength(1);
  });
});

describe("swapping", () => {
  const swapTo = (to: string) => {
    fireEvent.click(screen.getAllByRole("button", { name: "Swap" })[0]);
    fireEvent.change(screen.getByPlaceholderText(/e.g., Machine/), { target: { value: to } });
  };

  it("is remembered, and can be undone", () => {
    render(<Screen history={[]} />);
    swapTo("My Machine");
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    expect(onSwap).toHaveBeenLastCalledWith(first.id, { from: name, to: "My Machine" });
    expect(current.exercises[0]).toMatchObject({ name: "My Machine", swappedFrom: name });

    fireEvent.click(screen.getAllByRole("button", { name: "Swap" })[0]);
    fireEvent.click(screen.getByRole("button", { name: `Back to ${name}` }));
    expect(onSwap).toHaveBeenLastCalledWith(first.id, null);
    expect(current.exercises[0].name).toBe(name);
    expect(current.exercises[0].swappedFrom).toBeUndefined();
  });

  it("can be just for today", () => {
    render(<Screen history={[]} />);
    swapTo("My Machine");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    expect(onSwap).not.toHaveBeenCalled();
    expect(current.exercises[0].name).toBe("My Machine");
  });
});

it("shows weekly sets against the plan", () => {
  render(
    <ProgressView
      sessions={[finishedSession(program, 0, 1, 0)]} cycles={[cycle]} activeCycle={cycle}
      program={program} programs={programs} currentWeek={1} unit="kg"
      measurements={[]} onSaveMeasurement={vi.fn()} onDeleteMeasurement={vi.fn()}
    />
  );
  expect(screen.getByText("Weekly Sets vs Plan")).toBeTruthy();
  expect(screen.getAllByText(/^[1-9]\d* \/ \d+$/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "W2" }));
  expect(screen.queryAllByText(/^[1-9]\d* \/ \d+$/)).toHaveLength(0);
});

describe("exercise tools", () => {
  const open = (label: string) => fireEvent.click(screen.getAllByRole("button", { name: label })[0]);

  it("show warm-ups without adding sets, and plates per side", () => {
    render(<Screen history={[]} />);
    type("weight", "60");
    const before = current.exercises[0].sets.length;
    open("Warm-up");
    fireEvent.click(screen.getByRole("button", { name: "25 kg × 10" }));
    expect(current.exercises[0].sets).toHaveLength(before);
    expect(current.exercises.flatMap((e) => e.sets).some((x) => x.completed)).toBe(false);

    open("Plates");
    expect(screen.getByText("60 kg = 20 kg bar + 20 kg each side")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "15" }));
    expect(screen.getByText("60 kg = 15 kg bar + 22.5 kg each side")).toBeTruthy();
  });

  it("keep a note with the exercise", () => {
    render(<Screen history={[]} />);
    open("Add note");
    fireEvent.change(screen.getByLabelText(`Note for ${name}`), { target: { value: "seat at 4" } });
    open("Save Note");
    expect(screen.getByText("seat at 4")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Edit note" })).toHaveLength(1);
  });
});

it("warns about a stalled lift and offers a swap", () => {
  const flat = [0, 1, 2].map((i) =>
    finishedSession(program, 0, 1, i * 10, () => ({ weight: "20", reps: "6" }))
  );
  render(<Screen history={flat} />);
  expect(screen.getAllByText(/No progress in your last 3 workouts/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByRole("button", { name: "Swap it" })[0]);
  expect(screen.getByText("Swap Exercise")).toBeTruthy();
});

it("saves only the measurements that were filled in", () => {
  const save = vi.fn();
  render(<BodyPanel measurements={[]} unit="kg" onSave={save} onDelete={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Body weight (kg)"), { target: { value: "72,5" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Measurements" }));
  expect(save.mock.calls[0][0].values).toEqual({ weight: 72.5 });
});

it("summarises a finished block", () => {
  const done = { ...cycle, status: "completed" as const };
  render(
    <BlockSummaryCard
      cycles={[done]} programs={programs} unit="kg"
      sessions={[finishedSession(program, 0, 1, 0), finishedSession(program, 0, 2, 10, () => ({ weight: "55" }))]}
    />
  );
  expect(screen.getByText("+10.0% on average")).toBeTruthy();
  expect(screen.getByText(`Training days: 2 of ${program.days.length * 4}`)).toBeTruthy();
});

it("dates a workout to an earlier day, but not the future", () => {
  render(<Screen history={[]} />);
  const input = screen.getByLabelText("Workout Date");
  fireEvent.change(input, { target: { value: "2099-01-01" } });
  fireEvent.change(input, { target: { value: "2026-01-05" } });
  expect(new Date(current.startedAt).toDateString()).toBe(new Date(2026, 0, 5).toDateString());
});
