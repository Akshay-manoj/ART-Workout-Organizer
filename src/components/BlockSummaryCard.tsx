"use client";

import { useMemo, useState } from "react";
import { getBlockSummary } from "@/lib/progression";
import type { ProgramCycle, Unit, WorkoutProgram, WorkoutSession } from "@/lib/types";
import { getCycleBlockNumber, getCycleProgress } from "@/lib/utils";

interface BlockSummaryCardProps {
  cycles: ProgramCycle[];
  programs: WorkoutProgram[];
  sessions: WorkoutSession[];
  unit: Unit;
}

const heading = "text-[11px] font-semibold uppercase tracking-wider text-[#7c8c86]";

export function BlockSummaryCard({ cycles, programs, sessions, unit }: BlockSummaryCardProps) {
  const finished = useMemo(
    () =>
      cycles
        .filter(
          (c) =>
            c.status === "completed" ||
            getCycleProgress(c, programs.find((p) => p.id === c.programId), sessions).isComplete
        )
        .sort((a, b) => b.cycleNumber - a.cycleNumber),
    [cycles, programs, sessions]
  );
  const [chosenId, setChosenId] = useState("");
  const [showAll, setShowAll] = useState(false);
  const cycle = finished.find((c) => c.id === chosenId) ?? finished[0];
  const summary = useMemo(
    () =>
      cycle &&
      getBlockSummary(programs.find((p) => p.id === cycle.programId), cycle.id, sessions, unit),
    [cycle, programs, sessions, unit]
  );

  if (!cycle || !summary) {
    return (
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <h3 className="text-sm font-bold text-[#f2f6f5]">Block Summary</h3>
        <p className="mt-1 text-xs text-[#7c8c86]">
          Finish your first 4-week block to see strength gained, sets per muscle and missed days.
        </p>
      </section>
    );
  }

  const { lifts, muscles, missed, daysDone, daysPlanned } = summary;
  const shown = showAll ? lifts : lifts.slice(0, 5);
  const average = lifts.reduce((sum, l) => sum + l.change, 0) / Math.max(1, lifts.length);
  const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}%`;

  return (
    <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
      <h3 className="text-sm font-bold text-[#f2f6f5]">Block Summary</h3>
      <select
        value={cycle.id}
        onChange={(e) => {
          setChosenId(e.target.value);
          setShowAll(false);
        }}
        aria-label="Block to summarise"
        className="mt-3 w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2 text-sm font-semibold text-[#f2f6f5] outline-none"
      >
        {finished.map((c) => (
          <option key={c.id} value={c.id} className="bg-[#111615]">
            Block {getCycleBlockNumber(c)}: {c.programName}
            {c.cycleNumber > 5 ? ` (#${c.cycleNumber})` : ""}
          </option>
        ))}
      </select>

      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-2">
          <h4 className={heading}>Strength</h4>
          {lifts.length > 0 && (
            <span className="text-xs font-semibold text-[#4ad29d]">{signed(average)} on average</span>
          )}
        </div>
        {lifts.length === 0 ? (
          <p className="mt-1 text-xs text-[#7c8c86]">
            Log an exercise with weight at least twice in a block to compare it.
          </p>
        ) : (
          <>
            <p className="mt-0.5 text-[11px] text-[#7c8c86]">
              Estimated max, first workout to last ({unit})
            </p>
            <ul className="mt-2 space-y-1.5 text-xs">
              {shown.map((l) => (
                <li key={l.name} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-[#d1ddd8]">{l.name}</span>
                  <span className="shrink-0 tabular-nums text-[#8c9a95]">
                    {l.from.toFixed(1)} → {l.to.toFixed(1)}{" "}
                    <strong className={l.change < 0 ? "text-[#eab459]" : "text-[#4ad29d]"}>
                      {signed(l.change)}
                    </strong>
                  </span>
                </li>
              ))}
            </ul>
            {lifts.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAll(!showAll)}
                className="mt-1 py-1 text-[11px] font-medium text-[#4ad29d]"
              >
                {showAll ? "Show fewer" : `Show all ${lifts.length}`}
              </button>
            )}
          </>
        )}
      </div>

      <div className="mt-4">
        <h4 className={heading}>Working sets per muscle</h4>
        <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          {muscles.map((m) => (
            <li key={m.muscle} className="flex justify-between gap-2">
              <span className="text-[#d1ddd8]">{m.muscle}</span>
              <span className="tabular-nums text-[#8c9a95]">
                {m.done}
                {m.planned > 0 ? ` / ${m.planned}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {daysPlanned > 0 && (
        <div className="mt-4">
          <h4 className={heading}>
            Training days: {daysDone} of {daysPlanned}
          </h4>
          {missed.length === 0 ? (
            <p className="mt-1 text-xs text-[#4ad29d]">You didn&apos;t miss a day.</p>
          ) : (
            <ul className="mt-1.5 space-y-1 text-xs text-[#eab459]">
              {missed.map((m) => (
                <li key={m.week}>
                  Week {m.week} missed: {m.days.join(", ")}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
