"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import type {
  CardioEffort,
  CardioPlan,
  ProgramExercise,
  TechniqueType,
  WorkoutDay,
  WorkoutGroup,
  WorkoutProgram,
} from "@/lib/types";
import { MUSCLE_GROUPS, TECHNIQUE_META } from "@/lib/types";
import { CARDIO_TYPES, DEFAULT_CARDIO, EFFORT_META } from "@/lib/cardio";
import { DEFAULT_WEEK_PHASES } from "@/lib/seed";
import { uid } from "@/lib/utils";

interface ProgramEditorModalProps {
  initialProgram?: WorkoutProgram | null;
  onSave: (program: WorkoutProgram) => void;
  onClose: () => void;
}

const TECHNIQUES: TechniqueType[] = [
  "normal",
  "straight",
  "drop",
  "superset",
  "giant",
  "rest-pause",
];

const cardioField =
  "w-full min-w-0 rounded-lg border border-[#293532] bg-[#161e1c] px-2 py-2 text-xs text-[#e3ece8] outline-none focus:border-[#18b77a]";

function createEmptyExercise(name = ""): ProgramExercise {
  return {
    id: uid("ex"),
    name,
    muscleGroup: "Chest",
    sets: 3,
    repRange: "8–12",
    restSeconds: 90,
    dropCount: 2,
    restPauseSegments: 2,
  };
}

function createEmptyGroup(technique: TechniqueType = "normal"): WorkoutGroup {
  if (technique === "superset") {
    return {
      id: uid("grp"),
      technique,
      title: "Superset Pair",
      restSeconds: 90,
      exercises: [createEmptyExercise(), createEmptyExercise()],
    };
  }
  if (technique === "giant") {
    return {
      id: uid("grp"),
      technique,
      title: "Giant Set Circuit",
      restSeconds: 120,
      exercises: [createEmptyExercise(), createEmptyExercise(), createEmptyExercise()],
    };
  }
  return {
    id: uid("grp"),
    technique,
    restSeconds: technique === "straight" ? 150 : 90,
    restPauseSeconds: technique === "rest-pause" ? 15 : undefined,
    exercises: [
      {
        ...createEmptyExercise(),
        sets: technique === "rest-pause" ? 1 : technique === "drop" ? 2 : 3,
      },
    ],
  };
}

/** Number field that lets you type freely and clamps to range when you leave it. */
function NumberField({
  value,
  min,
  max,
  onCommit,
  label,
  className,
}: {
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
  label: string;
  className: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      aria-label={label}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const n = Math.round(Number(e.target.value));
        if (e.target.value !== "" && n >= min && n <= max) onCommit(n);
      }}
      onBlur={() => {
        if (draft !== null && draft !== "") {
          onCommit(Math.min(max, Math.max(min, Math.round(Number(draft)))));
        }
        setDraft(null);
      }}
      className={className}
    />
  );
}

export function ProgramEditorModal({
  initialProgram,
  onSave,
  onClose,
}: ProgramEditorModalProps) {
  const [name, setName] = useState(initialProgram?.name ?? "");
  const [description, setDescription] = useState(initialProgram?.description ?? "");
  const [weekPhases, setWeekPhases] = useState(
    initialProgram?.weekPhases ?? DEFAULT_WEEK_PHASES.map((p) => ({ ...p }))
  );
  const [days, setDays] = useState<WorkoutDay[]>(
    initialProgram?.days.length
      ? structuredClone(initialProgram.days)
      : [
          { id: uid("day"), name: "Push", groups: [createEmptyGroup("straight")] },
          { id: uid("day"), name: "Pull", groups: [createEmptyGroup("normal")] },
          { id: uid("day"), name: "Legs", groups: [createEmptyGroup("normal")] },
        ]
  );
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [section, setSection] = useState<"days" | "weeks">("days");
  const [error, setError] = useState("");

  const currentDay = days[activeDayIdx] ?? days[0];

  const updateDay = (idx: number, updater: (day: WorkoutDay) => WorkoutDay) => {
    setDays((prev) => prev.map((d, i) => (i === idx ? updater(d) : d)));
  };

  /** The written instructions describe the old session, so they go when it changes. */
  const changeCardio = (patch: Partial<CardioPlan>) =>
    updateDay(activeDayIdx, (d) =>
      d.cardio ? { ...d, cardio: { ...d.cardio, ...patch, notes: undefined } } : d
    );

  const addDay = () => {
    const newDay: WorkoutDay = {
      id: uid("day"),
      name: `Day ${days.length + 1}`,
      groups: [createEmptyGroup("normal")],
    };
    setDays((prev) => [...prev, newDay]);
    setActiveDayIdx(days.length);
  };

  const removeDay = (idx: number) => {
    if (days.length <= 1) return;
    setDays((prev) => prev.filter((_, i) => i !== idx));
    setActiveDayIdx((prev) => Math.max(0, Math.min(prev, days.length - 2)));
  };

  const changeGroupTechnique = (groupId: string, nextTech: TechniqueType) => {
    updateDay(activeDayIdx, (d) => ({
      ...d,
      groups: d.groups.map((g) => {
        if (g.id !== groupId) return g;
        let exercises = [...g.exercises];
        if (nextTech === "superset") {
          if (exercises.length < 2) exercises.push(createEmptyExercise());
          exercises = exercises.slice(0, 2);
        } else if (nextTech === "giant") {
          while (exercises.length < 3) exercises.push(createEmptyExercise());
        } else {
          exercises = [exercises[0] ?? createEmptyExercise()];
        }
        return {
          ...g,
          technique: nextTech,
          title:
            nextTech === "superset"
              ? g.title || "Superset Pair"
              : nextTech === "giant"
              ? g.title || "Giant Set"
              : undefined,
          restPauseSeconds: nextTech === "rest-pause" ? g.restPauseSeconds ?? 15 : undefined,
          exercises,
        };
      }),
    }));
  };

  const moveGroup = (groupIdx: number, dir: -1 | 1) => {
    const targetIdx = groupIdx + dir;
    if (targetIdx < 0 || targetIdx >= currentDay.groups.length) return;
    updateDay(activeDayIdx, (d) => {
      const copy = [...d.groups];
      [copy[groupIdx], copy[targetIdx]] = [copy[targetIdx], copy[groupIdx]];
      return { ...d, groups: copy };
    });
  };

  const handleSave = () => {
    if (!name.trim()) {
      setError("Program name is required.");
      return;
    }
    const cleanDays = days.map((d) => ({
      ...d,
      name: d.name.trim() || "Workout Day",
      groups: d.groups
        .map((g) => ({
          ...g,
          exercises: g.exercises
            .filter((e) => e.name.trim().length > 0)
            .map((e) => ({
              ...e,
              name: e.name.trim(),
              restSeconds: g.restSeconds,
            })),
        }))
        .filter((g) => g.exercises.length > 0),
    }));

    if (cleanDays.every((d) => d.groups.length === 0)) {
      setError("Add at least one named exercise before saving.");
      return;
    }

    const now = new Date().toISOString();
    onSave({
      id: initialProgram?.id ?? uid("prog"),
      name: name.trim(),
      description: description.trim() || "4-week custom bodybuilding split.",
      durationWeeks: 4,
      createdAt: initialProgram?.createdAt ?? now,
      updatedAt: now,
      weekPhases,
      days: cleanDays,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#283430] bg-[#0d1211] shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1f2926] px-4 py-3.5">
          <div>
            <h2 className="text-base font-bold text-[#f2f6f5]">
              {initialProgram ? "Edit 4-Week Block" : "New 4-Week Block"}
            </h2>
            <p className="text-[11px] text-[#7c8c86]">
              Fits any slot in your 20-week plan · All 6 techniques
            </p>
          </div>
          <button
            type="button"
            aria-label="Close editor"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#8c9a95] hover:bg-[#19211f] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {error && (
            <div className="rounded-xl border border-[#612d35] bg-[#261215] px-3 py-2 text-xs text-[#f29aa3]">
              {error}
            </div>
          )}

          {/* Program Info */}
          <div className="space-y-2.5">
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              placeholder="Program Name (e.g., Arnold 4-Week Block)"
              className="w-full rounded-xl border border-[#293532] bg-[#141b19] px-3.5 py-2.5 text-sm font-semibold text-[#f2f6f5] outline-none placeholder:text-[#56645f] focus:border-[#18b77a]"
            />
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description / goal for this 4-week block"
              className="w-full resize-none rounded-xl border border-[#293532] bg-[#141b19] px-3.5 py-2 text-xs text-[#d6e2dd] outline-none placeholder:text-[#56645f] focus:border-[#18b77a]"
            />
          </div>

          {/* Toggle Section */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#202927] bg-[#111615] p-1">
            <button
              type="button"
              onClick={() => setSection("days")}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                section === "days"
                  ? "bg-[#152d24] text-[#4ad29d]"
                  : "text-[#8c9a95] hover:text-[#f2f6f5]"
              }`}
            >
              Training Days ({days.length})
            </button>
            <button
              type="button"
              onClick={() => setSection("weeks")}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                section === "weeks"
                  ? "bg-[#152d24] text-[#4ad29d]"
                  : "text-[#8c9a95] hover:text-[#f2f6f5]"
              }`}
            >
              4-Week Progression
            </button>
          </div>

          {section === "weeks" ? (
            <div className="space-y-3">
              {weekPhases.map((phase, idx) => (
                <div
                  key={phase.week}
                  className="rounded-xl border border-[#222d2a] bg-[#121817] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#4ad29d]">
                      Week {phase.week}
                    </span>
                    <input
                      type="text"
                      value={phase.rirTarget}
                      onChange={(e) =>
                        setWeekPhases((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, rirTarget: e.target.value } : p
                          )
                        )
                      }
                      className="w-28 rounded-lg border border-[#293532] bg-[#161e1c] px-2 py-1 text-right text-xs text-[#e3ece8] outline-none focus:border-[#18b77a]"
                    />
                  </div>
                  <input
                    type="text"
                    value={phase.label}
                    onChange={(e) =>
                      setWeekPhases((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, label: e.target.value } : p
                        )
                      )
                    }
                    placeholder="Phase title"
                    className="mb-2 w-full rounded-lg border border-[#293532] bg-[#161e1c] px-2.5 py-1.5 text-xs font-medium text-[#f2f6f5] outline-none focus:border-[#18b77a]"
                  />
                  <textarea
                    rows={2}
                    value={phase.guidance}
                    onChange={(e) =>
                      setWeekPhases((prev) =>
                        prev.map((p, i) =>
                          i === idx ? { ...p, guidance: e.target.value } : p
                        )
                      )
                    }
                    className="w-full resize-none rounded-lg border border-[#293532] bg-[#161e1c] px-2.5 py-1.5 text-[11px] text-[#a5b4ae] outline-none focus:border-[#18b77a]"
                  />
                  <label className="mt-2 flex items-center gap-2 text-xs text-[#a5b4ae]">
                    <input
                      type="checkbox"
                      checked={phase.halfSets ?? false}
                      onChange={(e) =>
                        setWeekPhases((prev) =>
                          prev.map((p, i) =>
                            i === idx ? { ...p, halfSets: e.target.checked } : p
                          )
                        )
                      }
                      className="accent-[#18b77a]"
                    />
                    Easy week (about half the sets, no drops or rest-pause)
                  </label>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {/* Day Tabs */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
                {days.map((d, idx) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setActiveDayIdx(idx)}
                    className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      idx === activeDayIdx
                        ? "border-[#18b77a] bg-[#0f2920] text-[#4ad29d]"
                        : "border-[#25302d] bg-[#141a19] text-[#8c9a95] hover:text-[#e6efeb]"
                    }`}
                  >
                    {d.name || `Day ${idx + 1}`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={addDay}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-dashed border-[#30403b] px-2.5 py-1.5 text-xs font-medium text-[#4ad29d] hover:border-[#18b77a]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Day
                </button>
              </div>

              {/* Active Day Name & Remove */}
              {currentDay && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={currentDay.name}
                    onChange={(e) =>
                      updateDay(activeDayIdx, (d) => ({ ...d, name: e.target.value }))
                    }
                    placeholder="Day Name (Push, Pull, Legs...)"
                    className="flex-1 rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2 text-sm font-semibold text-[#f2f6f5] outline-none focus:border-[#18b77a]"
                  />
                  {days.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeDay(activeDayIdx)}
                      aria-label="Delete day"
                      className="rounded-xl border border-[#3d2528] bg-[#1f1315] p-2 text-[#e0818b] hover:bg-[#2a181b]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}

              {/* Exercise Groups */}
              <div className="space-y-3">
                {currentDay?.groups.map((grp, gIdx) => {
                  const meta = TECHNIQUE_META[grp.technique];
                  return (
                    <div
                      key={grp.id}
                      className="rounded-xl border border-[#24302d] bg-[#121817] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2724] pb-2">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={grp.technique}
                            onChange={(e) =>
                              changeGroupTechnique(grp.id, e.target.value as TechniqueType)
                            }
                            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold outline-none ${meta.badgeClass}`}
                          >
                            {TECHNIQUES.map((t) => (
                              <option key={t} value={t} className="bg-[#121817] text-[#e6eeeb]">
                                {TECHNIQUE_META[t].label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1 rounded-lg border border-[#25312e] bg-[#161e1c] px-2 py-1 text-[11px] text-[#9eb0aa]">
                            <span>Rest</span>
                            <NumberField
                              label="Rest seconds"
                              min={0}
                              max={600}
                              value={grp.restSeconds}
                              onCommit={(value) =>
                                updateDay(activeDayIdx, (d) => ({
                                  ...d,
                                  groups: d.groups.map((item) =>
                                    item.id === grp.id
                                      ? {
                                          ...item,
                                          restSeconds: value,
                                        }
                                      : item
                                  ),
                                }))
                              }
                              className="w-10 bg-transparent text-center font-semibold text-[#f2f6f5] outline-none"
                            />
                            <span>s</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Move group up"
                            onClick={() => moveGroup(gIdx, -1)}
                            disabled={gIdx === 0}
                            className="rounded p-1 text-[#7c8c86] hover:text-white disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Move group down"
                            onClick={() => moveGroup(gIdx, 1)}
                            disabled={gIdx === currentDay.groups.length - 1}
                            className="rounded p-1 text-[#7c8c86] hover:text-white disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Delete group"
                            onClick={() =>
                              updateDay(activeDayIdx, (d) => ({
                                ...d,
                                groups: d.groups.filter((item) => item.id !== grp.id),
                              }))
                            }
                            className="rounded p-1 text-[#7c8c86] hover:text-[#f0838d]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Optional Group Title for Superset/Giant */}
                      {(grp.technique === "superset" || grp.technique === "giant") && (
                        <input
                          type="text"
                          value={grp.title ?? ""}
                          onChange={(e) =>
                            updateDay(activeDayIdx, (d) => ({
                              ...d,
                              groups: d.groups.map((item) =>
                                item.id === grp.id ? { ...item, title: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="Group title (e.g., Antagonist Arm Superset)"
                          className="mt-2 w-full rounded-lg border border-[#24302d] bg-[#161e1c] px-2.5 py-1.5 text-xs text-[#dce8e3] outline-none focus:border-[#18b77a]"
                        />
                      )}

                      {/* Rest-pause mini rest */}
                      {grp.technique === "rest-pause" && (
                        <div className="mt-2 flex items-center gap-2 text-[11px] text-[#f0838d]">
                          <span>Short rest-pause interval:</span>
                          <NumberField
                            label="Rest-pause seconds"
                            min={5}
                            max={60}
                            value={grp.restPauseSeconds ?? 15}
                            onCommit={(value) =>
                              updateDay(activeDayIdx, (d) => ({
                                ...d,
                                groups: d.groups.map((item) =>
                                  item.id === grp.id
                                    ? {
                                        ...item,
                                        restPauseSeconds: value,
                                      }
                                    : item
                                ),
                              }))
                            }
                            className="w-12 rounded-md border border-[#52292f] bg-[#241417] px-1.5 py-0.5 text-center font-semibold text-[#f5adb4] outline-none"
                          />
                          <span>sec</span>
                        </div>
                      )}

                      {/* Exercises in Group */}
                      <div className="mt-2.5 space-y-2.5">
                        {grp.exercises.map((ex, eIdx) => (
                          <div
                            key={ex.id}
                            className="rounded-lg border border-[#1f2a27] bg-[#0e1312] p-2.5"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={ex.name}
                                onChange={(e) =>
                                  updateDay(activeDayIdx, (d) => ({
                                    ...d,
                                    groups: d.groups.map((item) =>
                                      item.id === grp.id
                                        ? {
                                            ...item,
                                            exercises: item.exercises.map((x) =>
                                              x.id === ex.id ? { ...x, name: e.target.value } : x
                                            ),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                placeholder={`Exercise ${eIdx + 1} name`}
                                className="flex-1 rounded-lg border border-[#26322f] bg-[#141a19] px-2.5 py-1.5 text-xs font-semibold text-[#f2f6f5] outline-none focus:border-[#18b77a]"
                              />
                              {grp.technique === "giant" && grp.exercises.length > 3 && (
                                <button
                                  type="button"
                                  aria-label="Remove exercise"
                                  onClick={() =>
                                    updateDay(activeDayIdx, (d) => ({
                                      ...d,
                                      groups: d.groups.map((item) =>
                                        item.id === grp.id
                                          ? {
                                              ...item,
                                              exercises: item.exercises.filter((x) => x.id !== ex.id),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="text-[#7c8c86] hover:text-[#f0838d]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>

                            <div className="mt-2 grid grid-cols-3 gap-1.5">
                              <select
                                value={ex.muscleGroup}
                                onChange={(e) =>
                                  updateDay(activeDayIdx, (d) => ({
                                    ...d,
                                    groups: d.groups.map((item) =>
                                      item.id === grp.id
                                        ? {
                                            ...item,
                                            exercises: item.exercises.map((x) =>
                                              x.id === ex.id
                                                ? { ...x, muscleGroup: e.target.value }
                                                : x
                                            ),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                className="rounded-lg border border-[#26322f] bg-[#141a19] px-2 py-1.5 text-[11px] text-[#cfdcd7] outline-none focus:border-[#18b77a]"
                              >
                                {MUSCLE_GROUPS.map((m) => (
                                  <option key={m} value={m} className="bg-[#121817]">
                                    {m}
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-1 rounded-lg border border-[#26322f] bg-[#141a19] px-2 py-1 text-[11px]">
                                <span className="text-[#6f7e78]">Sets</span>
                                <NumberField
                                  label="Number of sets"
                                  min={1}
                                  max={12}
                                  value={ex.sets}
                                  onCommit={(value) =>
                                    updateDay(activeDayIdx, (d) => ({
                                      ...d,
                                      groups: d.groups.map((item) =>
                                        item.id === grp.id
                                          ? {
                                              ...item,
                                              exercises: item.exercises.map((x) =>
                                                x.id === ex.id
                                                  ? {
                                                      ...x,
                                                      sets: value,
                                                    }
                                                  : x
                                              ),
                                            }
                                          : item
                                      ),
                                    }))
                                  }
                                  className="w-full bg-transparent text-right font-semibold text-[#f2f6f5] outline-none"
                                />
                              </div>

                              <input
                                type="text"
                                value={ex.repRange}
                                onChange={(e) =>
                                  updateDay(activeDayIdx, (d) => ({
                                    ...d,
                                    groups: d.groups.map((item) =>
                                      item.id === grp.id
                                        ? {
                                            ...item,
                                            exercises: item.exercises.map((x) =>
                                              x.id === ex.id
                                                ? { ...x, repRange: e.target.value }
                                                : x
                                            ),
                                          }
                                        : item
                                    ),
                                  }))
                                }
                                placeholder="8–12"
                                className="rounded-lg border border-[#26322f] bg-[#141a19] px-2 py-1.5 text-center text-[11px] font-semibold text-[#f2f6f5] outline-none focus:border-[#18b77a]"
                              />
                            </div>
                          </div>
                        ))}

                        {grp.technique === "giant" && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDay(activeDayIdx, (d) => ({
                                ...d,
                                groups: d.groups.map((item) =>
                                  item.id === grp.id
                                    ? {
                                        ...item,
                                        exercises: [...item.exercises, createEmptyExercise()],
                                      }
                                    : item
                                ),
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#c08ef5] hover:underline"
                          >
                            <Plus className="h-3 w-3" />
                            Add exercise to giant set
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Cardio */}
              {currentDay?.cardio ? (
                <div className="rounded-xl border border-[#24302d] bg-[#121817] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#e6eeeb]">
                      Cardio after lifting
                    </span>
                    <button
                      type="button"
                      aria-label="Remove cardio"
                      onClick={() => updateDay(activeDayIdx, (d) => ({ ...d, cardio: undefined }))}
                      className="rounded-lg p-1.5 text-[#e0818b]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 grid grid-cols-[1fr_64px_1fr] gap-1.5">
                    <select
                      aria-label="Cardio type"
                      value={currentDay.cardio.type}
                      onChange={(e) => changeCardio({ type: e.target.value })}
                      className={cardioField}
                    >
                      {[...new Set([currentDay.cardio.type, ...CARDIO_TYPES])].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                    <NumberField
                      key={currentDay.id}
                      label="Cardio minutes"
                      min={5}
                      max={180}
                      value={currentDay.cardio.minutes}
                      onCommit={(minutes) => changeCardio({ minutes })}
                      className={cardioField}
                    />
                    <select
                      aria-label="Cardio effort"
                      value={currentDay.cardio.effort}
                      onChange={(e) => changeCardio({ effort: e.target.value as CardioEffort })}
                      className={cardioField}
                    >
                      {(Object.keys(EFFORT_META) as CardioEffort[]).map((id) => (
                        <option key={id} value={id}>
                          {EFFORT_META[id].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    updateDay(activeDayIdx, (d) => ({ ...d, cardio: { ...DEFAULT_CARDIO } }))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#30403b] px-2.5 py-1.5 text-xs font-medium text-[#4ad29d]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Cardio
                </button>
              )}

              {/* Quick Add Buttons */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {TECHNIQUES.map((tech) => (
                  <button
                    key={tech}
                    type="button"
                    onClick={() =>
                      updateDay(activeDayIdx, (d) => ({
                        ...d,
                        groups: [...d.groups, createEmptyGroup(tech)],
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#273330] bg-[#141b19] px-2.5 py-1.5 text-[11px] font-medium text-[#b8c7c1] transition hover:border-[#18b77a] hover:text-[#4ad29d]"
                  >
                    <Plus className="h-3 w-3" />
                    {TECHNIQUE_META[tech].shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-[#1f2926] bg-[#0b100f] px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-[#2a3633] bg-[#151c1a] py-2.5 text-sm font-semibold text-[#c5d2cd] hover:bg-[#1b2421]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] hover:bg-[#1ed08b]"
          >
            Save Program
          </button>
        </div>
      </div>
    </div>
  );
}
