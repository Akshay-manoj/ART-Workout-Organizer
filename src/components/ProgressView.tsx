"use client";

import { useMemo, useState } from "react";
import { Activity, Award, Flame, TrendingUp } from "lucide-react";
import type {
  ProgramCycle,
  Unit,
  WeekNumber,
  WorkoutProgram,
  WorkoutSession,
} from "@/lib/types";
import { getMuscleWeek } from "@/lib/progression";
import {
  calcSessionVolume,
  convertWeightText,
  estimateE1RM,
  formatDateShort,
  parseNum,
} from "@/lib/utils";

interface ProgressViewProps {
  sessions: WorkoutSession[];
  cycles: ProgramCycle[];
  activeCycle: ProgramCycle;
  program: WorkoutProgram;
  currentWeek: WeekNumber;
  unit: Unit;
}

interface DataPoint {
  date: string;
  label: string;
  topWeight: number;
  e1rm: number;
  volume: number;
}

export function ProgressView({
  sessions,
  cycles,
  activeCycle,
  program,
  currentWeek,
  unit,
}: ProgressViewProps) {
  const completed = useMemo(
    () =>
      sessions
        .filter((s) => s.status === "completed")
        .sort((a, b) => (a.completedAt ?? a.startedAt).localeCompare(b.completedAt ?? b.startedAt)),
    [sessions]
  );

  // List of unique exercises logged across completed workouts
  const exerciseNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of completed) {
      for (const ex of s.exercises) {
        if (ex.sets.some((st) => st.completed)) {
          counts.set(ex.name, (counts.get(ex.name) ?? 0) + 1);
        }
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
  }, [completed]);

  const [selectedExercise, setSelectedExercise] = useState<string>("");
  const activeExercise =
    selectedExercise && exerciseNames.includes(selectedExercise)
      ? selectedExercise
      : exerciseNames[0] ?? "";

  const totalVolume = useMemo(
    () => completed.reduce((sum, s) => sum + calcSessionVolume(s, unit), 0),
    [completed, unit]
  );

  const completedCyclesCount = useMemo(
    () => cycles.filter((c) => c.status === "completed").length,
    [cycles]
  );

  // Weekly volume across active 4-week cycle
  const weeklyVolumes = useMemo(() => {
    const map: Record<WeekNumber, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const s of completed) {
      if (s.cycleId === activeCycle.id) {
        map[s.week] += calcSessionVolume(s, unit);
      }
    }
    return ([1, 2, 3, 4] as WeekNumber[]).map((week) => ({
      week,
      volume: Math.round(map[week]),
    }));
  }, [completed, activeCycle.id, unit]);

  const maxWeeklyVol = Math.max(1, ...weeklyVolumes.map((w) => w.volume));

  // Exercise progression time series
  const series = useMemo<DataPoint[]>(() => {
    if (!activeExercise) return [];
    const pts: DataPoint[] = [];
    for (const s of completed) {
      const ex = s.exercises.find((e) => e.name === activeExercise);
      if (!ex) continue;
      const done = ex.sets.filter((st) => st.completed);
      if (done.length === 0) continue;
      let topWeight = 0;
      let bestE1rm = 0;
      let volume = 0;
      for (const st of done) {
        const w = parseNum(convertWeightText(st.weight, s.unit ?? unit, unit));
        const r = parseNum(st.reps);
        if (w > topWeight) topWeight = w;
        const est = estimateE1RM(w, r);
        if (est > bestE1rm) bestE1rm = est;
        volume += w * r;
      }
      const dateStr = s.completedAt ?? s.startedAt;
      pts.push({
        date: dateStr,
        label: formatDateShort(dateStr),
        topWeight,
        e1rm: Math.round(bestE1rm * 10) / 10,
        volume: Math.round(volume),
      });
    }
    return pts;
  }, [activeExercise, completed, unit]);

  const bestPr = useMemo(() => {
    if (series.length === 0) return null;
    return series.reduce((best, p) => (p.e1rm > best.e1rm ? p : best), series[0]);
  }, [series]);

  // Muscle group breakdown (completed sets)
  const muscleBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of completed) {
      for (const ex of s.exercises) {
        const doneCount = ex.sets.filter((st) => st.completed).length;
        if (doneCount > 0) {
          map.set(ex.muscleGroup, (map.get(ex.muscleGroup) ?? 0) + doneCount);
        }
      }
    }
    return Array.from(map.entries())
      .map(([muscle, sets]) => ({ muscle, sets }))
      .sort((a, b) => b.sets - a.sets)
      .slice(0, 7);
  }, [completed]);

  const [muscleWeek, setMuscleWeek] = useState<WeekNumber>(currentWeek);
  const muscleRows = useMemo(
    () => getMuscleWeek(program, activeCycle.id, muscleWeek, sessions),
    [program, activeCycle.id, muscleWeek, sessions]
  );

  const maxMuscleSets = Math.max(1, ...muscleBreakdown.map((m) => m.sets));

  // SVG chart helper
  const renderLineChart = () => {
    if (series.length === 0) return null;
    const width = 340;
    const height = 148;
    const padX = 16;
    const padY = 18;
    const values = series.map((p) => p.e1rm);
    const minV = Math.min(...values);
    const maxV = Math.max(...values);
    const span = Math.max(5, maxV - minV);

    const coords = series.map((p, idx) => {
      const x =
        series.length === 1
          ? width / 2
          : padX + (idx / (series.length - 1)) * (width - padX * 2);
      const y = height - padY - ((p.e1rm - minV) / span) * (height - padY * 2);
      return { x, y, ...p };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

    return (
      <div className="mt-3">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
          <defs>
            <linearGradient id="emeraldGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#18b77a" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#18b77a" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            x1={padX}
            y1={height - padY}
            x2={width - padX}
            y2={height - padY}
            stroke="#222d2a"
            strokeWidth="1"
          />
          {coords.length > 1 && <path d={areaPath} fill="url(#emeraldGrad)" />}
          {coords.length > 1 && (
            <path
              d={linePath}
              fill="none"
              stroke="#1ed08b"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {coords.map((c, i) => (
            <g key={i}>
              <circle
                cx={c.x}
                cy={c.y}
                r="4"
                fill="#0b100f"
                stroke="#1ed08b"
                strokeWidth="2"
              />
              {(i === 0 || i === coords.length - 1 || coords.length <= 5) && (
                <text
                  x={c.x}
                  y={height - 3}
                  textAnchor="middle"
                  fill="#7c8c86"
                  fontSize="9"
                >
                  {c.label}
                </text>
              )}
              {(i === coords.length - 1 || c.e1rm === bestPr?.e1rm) && (
                <text
                  x={c.x}
                  y={Math.max(11, c.y - 8)}
                  textAnchor="middle"
                  fill="#4ad29d"
                  fontSize="9.5"
                  fontWeight="700"
                >
                  {Math.round(c.e1rm)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#7c8c86]">
            <Flame className="h-3.5 w-3.5 text-[#18b77a]" />
            Workouts Saved
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#f2f6f5]">
            {completed.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#7c8c86]">
            <Activity className="h-3.5 w-3.5 text-[#18b77a]" />
            Total Volume
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#f2f6f5]">
            {totalVolume >= 1000
              ? `${(totalVolume / 1000).toFixed(1)}k`
              : Math.round(totalVolume)}
            <span className="ml-1 text-xs font-medium text-[#7c8c86]">{unit}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#7c8c86]">
            <TrendingUp className="h-3.5 w-3.5 text-[#18b77a]" />
            Active Cycle
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#f2f6f5]">
            #{activeCycle.cycleNumber}
          </p>
        </div>
        <div className="rounded-2xl border border-[#202927] bg-[#101514] p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#7c8c86]">
            <Award className="h-3.5 w-3.5 text-[#18b77a]" />
            Cycles Completed
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#f2f6f5]">
            {completedCyclesCount}
          </p>
        </div>
      </div>

      {/* Weekly sets per muscle against the plan */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#f2f6f5]">Weekly Sets vs Plan</h3>
          <div className="flex gap-1">
            {([1, 2, 3, 4] as WeekNumber[]).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={w === muscleWeek}
                onClick={() => setMuscleWeek(w)}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                  w === muscleWeek
                    ? "border-[#18b77a] bg-[#0f2920] text-[#45d99f]"
                    : "border-[#25302d] bg-[#151c1a] text-[#a5b4ae]"
                }`}
              >
                W{w}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-[11px] text-[#7c8c86]">
          Working sets only. Drops and rest-pause bursts aren&apos;t counted.
        </p>
        <div className="mt-3 space-y-2.5">
          {muscleRows.map((row) => (
            <div key={row.muscle}>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="font-medium text-[#d1ddd8]">{row.muscle}</span>
                <span className="font-semibold tabular-nums text-[#4ad29d]">
                  {row.done} / {row.planned}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#192220]">
                <div
                  className="h-full rounded-full bg-[#18b77a]"
                  style={{
                    width: `${Math.min(100, (row.done / Math.max(1, row.planned)) * 100)}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Exercise Progression Chart */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#f2f6f5]">Exercise Progression</h3>
          <span className="text-[11px] text-[#7c8c86]">Est. 1RM ({unit})</span>
        </div>

        {exerciseNames.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[#24302d] py-8 text-center text-xs text-[#7c8c86]">
            Complete your first workout to unlock strength charts & PR tracking.
          </p>
        ) : (
          <>
            <select
              value={activeExercise}
              onChange={(e) => setSelectedExercise(e.target.value)}
              className="mt-3 w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2 text-sm font-semibold text-[#f2f6f5] outline-none focus:border-[#18b77a]"
            >
              {exerciseNames.map((name) => (
                <option key={name} value={name} className="bg-[#111615]">
                  {name}
                </option>
              ))}
            </select>

            {bestPr && (
              <div className="mt-3 flex items-center justify-between rounded-xl border border-[#1d4e3c] bg-[#0f241c] px-3 py-2 text-xs">
                <span className="font-medium text-[#9ad9bf]">Best Est. 1RM</span>
                <span className="font-bold text-[#3fd298]">
                  {bestPr.e1rm} {unit} (Top set {bestPr.topWeight} {unit} · {bestPr.label})
                </span>
              </div>
            )}

            {renderLineChart()}
          </>
        )}
      </section>

      {/* Weekly Volume Chart */}
      <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#f2f6f5]">
            Cycle #{activeCycle.cycleNumber} Weekly Volume
          </h3>
          <span className="text-[11px] text-[#7c8c86]">{unit}</span>
        </div>

        <div className="mt-4 grid grid-cols-4 items-end gap-3 h-32">
          {weeklyVolumes.map((item) => {
            const pct = item.volume > 0 ? Math.max(10, (item.volume / maxWeeklyVol) * 100) : 4;
            return (
              <div key={item.week} className="flex h-full flex-col items-center justify-end gap-1.5">
                <span className="text-[10px] font-semibold tabular-nums text-[#8c9a95]">
                  {item.volume > 0
                    ? item.volume >= 1000
                      ? `${(item.volume / 1000).toFixed(1)}k`
                      : item.volume
                    : "—"}
                </span>
                <div className="flex w-full flex-1 items-end rounded-lg bg-[#161e1c] p-1">
                  <div
                    className={`w-full rounded-md transition-all duration-300 ${
                      item.volume > 0 ? "bg-[#18b77a]" : "bg-[#222d2a]"
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span className="text-xs font-bold text-[#cbd6d2]">W{item.week}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Muscle Group Breakdown */}
      {muscleBreakdown.length > 0 && (
        <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
          <h3 className="text-sm font-bold text-[#f2f6f5]">All-Time Sets by Muscle</h3>
          <div className="mt-3 space-y-2.5">
            {muscleBreakdown.map((row) => (
              <div key={row.muscle}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#d1ddd8]">{row.muscle}</span>
                  <span className="font-semibold tabular-nums text-[#4ad29d]">
                    {row.sets} sets
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#192220]">
                  <div
                    className="h-full rounded-full bg-[#18b77a]"
                    style={{ width: `${(row.sets / maxMuscleSets) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
