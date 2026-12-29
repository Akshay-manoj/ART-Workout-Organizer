"use client";

import { useState } from "react";
import { Check, Disc3, Flame, StickyNote } from "lucide-react";
import {
  BAR_OPTIONS,
  defaultBar,
  isBarbellExercise,
  loadPlates,
  warmupSets,
} from "@/lib/loading";
import type { ExercisePref, Unit } from "@/lib/types";
import { parseNum } from "@/lib/utils";

interface ExerciseToolsProps {
  name: string;
  /** Weight of the next working set. */
  weight: string;
  unit: Unit;
  pref: ExercisePref;
  onChangePref: (pref: ExercisePref) => void;
}

type Panel = "warmup" | "plates" | "note";

const panelClass = "mt-2 rounded-xl border border-[#212b28] bg-[#0c1110] p-3";

export function ExerciseTools({ name, weight, unit, pref, onChangePref }: ExerciseToolsProps) {
  const [open, setOpen] = useState<Panel | null>(null);
  const [warmed, setWarmed] = useState<number[]>([]);
  const [draft, setDraft] = useState("");

  const total = parseNum(weight);
  const barbell = isBarbellExercise(name);
  const bar = pref.bar?.unit === unit ? pref.bar.weight : defaultBar(name, unit);
  const warmups = open === "warmup" ? warmupSets(weight, unit, barbell ? bar : null) : [];
  const load = open === "plates" ? loadPlates(total, bar, unit) : null;

  const toggle = (panel: Panel) => {
    if (panel === "note") setDraft(pref.note ?? "");
    setOpen(open === panel ? null : panel);
  };
  const saveNote = () => {
    onChangePref({ ...pref, note: draft.trim() || undefined });
    setOpen(null);
  };

  const tab = (panel: Panel, label: string, Icon: typeof Flame) => (
    <button
      type="button"
      onClick={() => toggle(panel)}
      aria-expanded={open === panel}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
        open === panel
          ? "border-[#18b77a] bg-[#0f2920] text-[#45d99f]"
          : "border-[#24302d] bg-[#141a19] text-[#a3b3ad]"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );

  return (
    <div className="mt-2">
      {pref.note && open !== "note" && (
        <p className="mb-2 whitespace-pre-wrap break-words rounded-lg border border-[#4d3d20] bg-[#1e180f] px-2.5 py-1.5 text-[11px] text-[#eab459]">
          {pref.note}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {total > 0 && tab("warmup", "Warm-up", Flame)}
        {total > 0 && barbell && tab("plates", "Plates", Disc3)}
        {tab("note", pref.note ? "Edit note" : "Add note", StickyNote)}
      </div>

      {open === "warmup" && total > 0 && (
        <div className={panelClass}>
          {warmups.length === 0 ? (
            <p className="text-[11px] text-[#a3b3ad]">
              This weight is light enough to go straight into your sets.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {warmups.map((s, i) => {
                  const done = warmed.includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={done}
                      onClick={() =>
                        setWarmed(done ? warmed.filter((x) => x !== i) : [...warmed, i])
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold tabular-nums ${
                        done
                          ? "border-[#1ed08b] bg-[#18b77a] text-[#051a11]"
                          : "border-[#2b3734] bg-[#161e1c] text-[#d8e3df]"
                      }`}
                    >
                      {done && <Check className="h-3.5 w-3.5" />}
                      {s.weight} {unit} × {s.reps}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-[#7c8c86]">
                For {weight} {unit}. Not counted in your sets or totals.
              </p>
            </>
          )}
        </div>
      )}

      {open === "plates" && total > 0 && (
        <div className={panelClass}>
          <div className="flex items-center gap-1.5" role="group" aria-label="Bar weight">
            <span className="flex-1 text-[11px] text-[#a3b3ad]">Bar ({unit})</span>
            {BAR_OPTIONS[unit].map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={bar === option}
                onClick={() => onChangePref({ ...pref, bar: { weight: option, unit } })}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  bar === option
                    ? "border-[#18b77a] bg-[#0f2920] text-[#45d99f]"
                    : "border-[#25302d] bg-[#151c1a] text-[#a5b4ae]"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm font-semibold text-[#f2f6f5]">
            {!load
              ? `${weight} ${unit} is lighter than the bar.`
              : load.perSide === 0
                ? `${load.total} ${unit} = just the bar`
                : `${load.total} ${unit} = ${bar} ${unit} bar + ${load.perSide} ${unit} each side`}
          </p>
          {load && load.plates.length > 0 && (
            <p className="mt-1 text-xs text-[#a3b3ad]">Each side: {load.plates.join(" + ")}</p>
          )}
          {load && Math.abs(load.total - total) > 0.001 && (
            <p className="mt-1 text-[11px] text-[#eab459]">
              Closest you can load to {weight} {unit} without going over.
            </p>
          )}
        </div>
      )}

      {open === "note" && (
        <div className={panelClass}>
          <textarea
            rows={2}
            maxLength={300}
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label={`Note for ${name}`}
            placeholder="Seat at 4, left shoulder: go lighter..."
            className="w-full resize-none rounded-lg border border-[#232f2c] bg-[#141a19] px-2.5 py-2 text-sm text-[#e8f0ed] outline-none placeholder:text-[#52605b] focus:border-[#18b77a]"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#7c8c86]">Shown every time you do this exercise.</span>
            <button
              type="button"
              onClick={saveNote}
              className="shrink-0 rounded-lg bg-[#18b77a] px-3 py-1.5 text-xs font-bold text-[#051a11]"
            >
              Save Note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
