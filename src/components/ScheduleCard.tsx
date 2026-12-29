"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Dumbbell, Minus, X } from "lucide-react";
import { addDays, buildSchedule, type PlannedWorkout, type ScheduleDay } from "@/lib/schedule";
import type { ProgramCycle, WeekNumber, WorkoutProgram, WorkoutSession } from "@/lib/types";
import { useToday } from "@/lib/useToday";
import { getCycleBlockNumber, getGlobalWeek } from "@/lib/utils";

interface ScheduleCardProps {
  program: WorkoutProgram;
  cycle: ProgramCycle;
  sessions: WorkoutSession[];
  trainingDays: number[];
  /** The workout open below, so the card doesn't offer to open it again. */
  openWeek: WeekNumber;
  openDayId: string;
  onOpenWorkout: (week: WeekNumber, dayId: string) => void;
  onChangeTrainingDays: (days: number[]) => void;
  onOpenPlan: () => void;
}

const NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

const LOOK = {
  done: { icon: Check, label: "Done", cell: "border-[#1f5c45] bg-[#123326] text-[#4ad29d]" },
  due: { icon: Dumbbell, label: "Due", cell: "border-[#2a3633] bg-[#161e1c] text-[#d8e3df]" },
  missed: { icon: X, label: "Missed", cell: "border-[#4d3d20] bg-[#1e180f] text-[#eab459]" },
  unlogged: { icon: Minus, label: "Not logged", cell: "border-[#2a3633] bg-[#161e1c] text-[#8c9a95]" },
  rest: { icon: Minus, label: "Rest", cell: "border-[#1c2422] bg-[#0c1110] text-[#6f7e78]" },
};

export function ScheduleCard({
  program,
  cycle,
  sessions,
  trainingDays,
  openWeek,
  openDayId,
  onOpenWorkout,
  onChangeTrainingDays,
  onOpenPlan,
}: ScheduleCardProps) {
  const today = useToday();
  const [expanded, setExpanded] = useState(false);
  const schedule = useMemo(
    () => buildSchedule(program, cycle, sessions, trainingDays, today),
    [program, cycle, sessions, trainingDays, today]
  );
  const { days, next, started, blockDone } = schedule;
  const now = schedule.today;

  const isOpen = (w: PlannedWorkout) => w.week === openWeek && w.day.id === openDayId;
  const weekLabel = (w: PlannedWorkout) =>
    `Week ${getGlobalWeek(getCycleBlockNumber(cycle), w.week)}`;
  const when = (d: ScheduleDay) => (d.date === addDays(today, 1) ? "tomorrow" : NAMES[d.weekday]);
  const nextText = next?.workout ? `Next: ${next.workout.day.name}, ${when(next)}` : null;

  let title: string;
  let detail: string | null;
  if (now.status === "due" && now.workout) {
    title = `Today: ${now.workout.day.name}`;
    detail = [weekLabel(now.workout), started ? "in progress" : now.workout.day.focus,
      !started && now.workout.day.cardio && `${now.workout.day.cardio.minutes} min cardio`]
      .filter(Boolean)
      .join(" · ");
  } else if (blockDone) {
    title = "Block finished!";
    detail = "Every workout is logged. Start your next block when you're ready.";
  } else if (now.status === "done") {
    title = `Done today: ${now.logged.join(", ")}`;
    detail = nextText;
  } else {
    title = "Rest day";
    detail = nextText;
  }

  const toggleDay = (weekday: number) => {
    const has = trainingDays.includes(weekday);
    if (has && trainingDays.length === 1) return; // at least one day is needed
    onChangeTrainingDays(
      has ? trainingDays.filter((d) => d !== weekday) : [...trainingDays, weekday].sort()
    );
  };

  return (
    <section
      aria-label="Weekly schedule"
      className="rounded-2xl border border-[#1d4e3c] bg-[#0f1b17] p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-[#f2f6f5]">{title}</h2>
          {detail && <p className="mt-0.5 text-xs text-[#9eb0aa]">{detail}</p>}
        </div>
        {now.status === "due" && now.workout ? (
          isOpen(now.workout) ? (
            <span className="shrink-0 text-[11px] font-medium text-[#4ad29d]">Open below</span>
          ) : (
            <button
              type="button"
              onClick={() => now.workout && onOpenWorkout(now.workout.week, now.workout.day.id)}
              className="shrink-0 rounded-xl bg-[#18b77a] px-4 py-2.5 text-sm font-bold text-[#051a11] active:scale-95"
            >
              {started ? "Continue" : "Start"}
            </button>
          )
        ) : (
          blockDone && (
            <button
              type="button"
              onClick={onOpenPlan}
              className="shrink-0 rounded-xl bg-[#18b77a] px-4 py-2.5 text-sm font-bold text-[#051a11] active:scale-95"
            >
              Open Plan
            </button>
          )
        )}
      </div>

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        aria-label={expanded ? "Hide this week's workouts" : "Show this week's workouts"}
        className="mt-3 flex w-full items-center gap-1"
      >
        {days.map((d) => {
          const { icon: Icon, cell } = LOOK[d.status];
          return (
            <span
              key={d.date}
              className={`flex flex-1 flex-col items-center gap-1 rounded-lg border py-1.5 ${cell} ${
                d.date === today ? "ring-2 ring-[#18b77a]" : ""
              }`}
            >
              <span className="text-[10px] font-semibold">{NAMES[d.weekday].slice(0, 3)}</span>
              <Icon className="h-3.5 w-3.5" />
            </span>
          );
        })}
        <ChevronDown
          className={`ml-0.5 h-4 w-4 shrink-0 text-[#8c9a95] transition ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded && (
        <div className="mt-3 border-t border-[#1e3d31] pt-2">
          <ul>
            {days.map((d) => (
              <li
                key={d.date}
                className="flex min-h-9 items-center justify-between gap-2 text-xs text-[#d1ddd8]"
              >
                <span className={d.date === today ? "font-bold text-[#4ad29d]" : ""}>
                  {NAMES[d.weekday]}
                </span>
                {d.workout && d.status === "due" ? (
                  <button
                    type="button"
                    onClick={() => d.workout && onOpenWorkout(d.workout.week, d.workout.day.id)}
                    className="min-w-0 truncate py-2 text-right font-semibold text-[#4ad29d] underline-offset-2 hover:underline"
                  >
                    {d.workout.day.name}
                  </button>
                ) : (
                  <span
                    className={`min-w-0 truncate text-right ${
                      d.status === "missed" ? "text-[#eab459]" : "text-[#8c9a95]"
                    }`}
                  >
                    {d.logged.length > 0 ? `${d.logged.join(", ")} ✓` : LOOK[d.status].label}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {days.some((d) => d.status === "missed") && (
            <p className="mt-1 text-[11px] text-[#9eb0aa]">
              Missed workouts move forward, so nothing gets skipped.
            </p>
          )}

          {days.some((d) => d.status === "missed" || d.status === "unlogged") && (
            <p className="mt-1 text-[11px] text-[#9eb0aa]">
              Trained on one of those days? Open the workout and change its date above Session Notes.
            </p>
          )}

          <div role="group" aria-label="Training days" className="mt-3">
            <p className="text-[11px] font-semibold text-[#8c9a95]">Training days</p>
            <div className="mt-1.5 flex gap-1">
              {MONDAY_FIRST.map((weekday) => {
                const on = trainingDays.includes(weekday);
                return (
                  <button
                    key={weekday}
                    type="button"
                    aria-pressed={on}
                    aria-label={`Train on ${NAMES[weekday]}`}
                    onClick={() => toggleDay(weekday)}
                    className={`h-10 flex-1 rounded-lg border text-[11px] font-semibold ${
                      on
                        ? "border-[#18b77a] bg-[#0f2920] text-[#45d99f]"
                        : "border-[#25302d] bg-[#151c1a] text-[#8c9a95]"
                    }`}
                  >
                    {NAMES[weekday].slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
