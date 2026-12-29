// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProgressView } from "@/components/ProgressView";
import { WorkoutView } from "@/components/WorkoutView";
import type { WorkoutSession } from "@/lib/types";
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
      program={program} currentWeek={1} unit="kg"
    />
  );
  expect(screen.getByText("Weekly Sets vs Plan")).toBeTruthy();
  expect(screen.getAllByText(/^[1-9]\d* \/ \d+$/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "W2" }));
  expect(screen.queryAllByText(/^[1-9]\d* \/ \d+$/)).toHaveLength(0);
});
