// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardioCard } from "@/components/CardioCard";
import { ProgramEditorModal } from "@/components/ProgramEditorModal";
import { createCardioLog, DEFAULT_CARDIO, getCardioWeek } from "@/lib/cardio";
import type { CardioLog } from "@/lib/types";
import { createSessionFromDay, getCycleProgress } from "@/lib/utils";
import { isValidRecord } from "@/lib/validate";
import { cycleFor, finishedSession, programs, programWithEasyWeek } from "./helpers";

afterEach(cleanup);

describe("starter programs", () => {
  it("have cardio every day, with at most one interval day", () => {
    for (const p of programs) {
      expect(p.days.every((d) => d.cardio)).toBe(true);
      expect(p.days.filter((d) => d.cardio?.effort === "intervals").length).toBeLessThan(2);
      expect(isValidRecord("programs", p)).toBe(true);
    }
  });

  it("never put intervals on a leg day or the day before one", () => {
    const legs = /quads|hams/;
    for (const p of programs) {
      p.days.forEach((d, i) => {
        if (d.cardio?.effort !== "intervals") return;
        expect(d.id).not.toMatch(legs);
        expect(p.days[(i + 1) % p.days.length].id).not.toMatch(legs);
      });
    }
  });
});

it("turns intervals into easy cardio in easy weeks", () => {
  const program = programWithEasyWeek();
  const day = { ...program.days[0], cardio: { ...DEFAULT_CARDIO, effort: "intervals" as const } };
  const effort = (week: 1 | 2) =>
    createSessionFromDay(program, cycleFor(program), day, week, [], "kg").cardio?.effort;
  expect([effort(1), effort(2)]).toEqual(["easy", "intervals"]);
});

it("adds up the week, without cardio holding the week back", () => {
  const program = programs[0];
  const cycle = cycleFor(program);
  const logs = program.days.map((_, i) => finishedSession(program, i, 1, i));
  expect(getCycleProgress(cycle, program, logs).completedWeeks).toEqual([1]);
  expect(getCardioWeek(program, cycle.id, 1, logs)).toEqual({ done: 0, planned: 75 });
  logs[0].cardio = { ...createCardioLog(DEFAULT_CARDIO), minutes: "18", completed: true };
  expect(getCardioWeek(program, cycle.id, 1, logs).done).toBe(18);
  expect(getCardioWeek(program, cycle.id, 2, logs).done).toBe(0);
});

it("accepts logs with or without cardio, but not broken cardio", () => {
  const log = finishedSession(programs[0], 0, 1, 0);
  expect(isValidRecord("sessions", log)).toBe(true);
  expect(isValidRecord("sessions", { ...log, cardio: undefined })).toBe(true);
  expect(isValidRecord("sessions", { ...log, cardio: { type: "Run" } })).toBe(false);
});

describe("cardio card", () => {
  let current: CardioLog | undefined;
  function Card({ start }: { start?: CardioLog }) {
    const [cardio, setCardio] = useState(start);
    return (
      <CardioCard
        cardio={cardio}
        plan={DEFAULT_CARDIO}
        onChange={(next) => {
          current = next;
          setCardio(next);
        }}
      />
    );
  }

  it("logs the planned time in one tap, and stops counting if the time is cleared", () => {
    render(<Card start={createCardioLog(DEFAULT_CARDIO)} />);
    fireEvent.click(screen.getByLabelText("Mark cardio complete"));
    expect(current).toMatchObject({ minutes: "20", completed: true });
    fireEvent.change(screen.getByLabelText("Cardio minutes"), { target: { value: "" } });
    expect(current?.completed).toBe(false);
  });

  it("can be changed, removed and added back", () => {
    render(<Card start={createCardioLog(DEFAULT_CARDIO)} />);
    fireEvent.change(screen.getByLabelText("Cardio type"), { target: { value: "Swim" } });
    expect(current?.type).toBe("Swim");
    fireEvent.click(screen.getByLabelText("Remove cardio from this workout"));
    expect(current).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Add cardio" }));
    expect(current?.targetMinutes).toBe(20);
  });
});

it("can be edited in a program", () => {
  const save = vi.fn();
  render(<ProgramEditorModal initialProgram={programs[0]} onSave={save} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Cardio effort"), { target: { value: "moderate" } });
  fireEvent.change(screen.getByLabelText("Cardio minutes"), { target: { value: "30" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Program" }));
  expect(save.mock.calls[0][0].days[0].cardio).toMatchObject({ minutes: 30, effort: "moderate" });
  expect(save.mock.calls[0][0].days[1].cardio).toEqual(programs[0].days[1].cardio);
});
