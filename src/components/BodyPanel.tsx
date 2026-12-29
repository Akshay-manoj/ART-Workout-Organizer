"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { BODY_FIELDS, bodyUnit, bodyValue, localDate, mergeMeasurement } from "@/lib/body";
import type { BodyField, Measurement, Unit } from "@/lib/types";
import { formatDateShort, parseNum, sanitizeDecimal } from "@/lib/utils";
import { LineChart } from "./LineChart";

interface BodyPanelProps {
  measurements: Measurement[];
  unit: Unit;
  onSave: (measurement: Measurement) => void;
  onDelete: (id: string) => void;
}

const inputClass =
  "w-full rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2 text-sm font-semibold text-[#f2f6f5] outline-none focus:border-[#18b77a]";

// Local midnight: a bare date would be read as UTC and can show the day before
const dayLabel = (date: string) => formatDateShort(`${date}T00:00:00`);

export function BodyPanel({ measurements, unit, onSave, onDelete }: BodyPanelProps) {
  const [date, setDate] = useState(() => localDate());
  const [inputs, setInputs] = useState<Partial<Record<BodyField, string>>>({});
  const [field, setField] = useState<BodyField>("weight");

  const points = measurements.flatMap((m) => {
    const value = bodyValue(m, field, unit);
    return value === undefined ? [] : [{ label: dayLabel(m.date), value }];
  });
  const change =
    points.length > 1
      ? Math.round((points[points.length - 1].value - points[0].value) * 10) / 10
      : null;
  const hasInput = BODY_FIELDS.some(({ id }) => parseNum(inputs[id] ?? "") > 0);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasInput || !date) return;
    const values: Measurement["values"] = {};
    for (const { id } of BODY_FIELDS) {
      const value = parseNum(inputs[id] ?? "");
      if (value > 0) values[id] = value;
    }
    onSave(mergeMeasurement(measurements.find((m) => m.date === date), date, unit, values));
    setInputs({});
  };

  return (
    <section className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
      <h3 className="text-sm font-bold text-[#f2f6f5]">Body Measurements</h3>
      <form onSubmit={save} className="mt-3 grid grid-cols-2 gap-2.5">
        <label className="text-[11px] text-[#8c9a95]">
          Date
          <input
            type="date"
            required
            value={date}
            max={localDate()}
            onChange={(e) => setDate(e.target.value)}
            className={`mt-1 ${inputClass} [color-scheme:dark]`}
          />
        </label>
        {BODY_FIELDS.map(({ id, label }) => (
          <label key={id} className="text-[11px] text-[#8c9a95]">
            {label} ({bodyUnit(id, unit)})
            <input
              type="text"
              inputMode="decimal"
              value={inputs[id] ?? ""}
              onChange={(e) => setInputs({ ...inputs, [id]: sanitizeDecimal(e.target.value) })}
              className={`mt-1 ${inputClass}`}
            />
          </label>
        ))}
        <button
          type="submit"
          disabled={!hasInput}
          className="col-span-2 rounded-xl bg-[#18b77a] py-2.5 text-sm font-bold text-[#051a11] disabled:opacity-40"
        >
          Save Measurements
        </button>
      </form>

      {measurements.length > 0 && (
        <div className="mt-4 border-t border-[#1e2724] pt-3">
          <div className="flex items-center justify-between gap-2">
            <select
              value={field}
              onChange={(e) => setField(e.target.value as BodyField)}
              aria-label="Measurement to chart"
              className="rounded-xl border border-[#293532] bg-[#141b19] px-3 py-2 text-xs font-semibold text-[#f2f6f5] outline-none"
            >
              {BODY_FIELDS.map(({ id, label }) => (
                <option key={id} value={id} className="bg-[#111615]">
                  {label}
                </option>
              ))}
            </select>
            {change !== null && (
              <span className="text-xs font-semibold tabular-nums text-[#4ad29d]">
                {change > 0 ? "+" : ""}
                {change} {bodyUnit(field, unit)} since {points[0].label}
              </span>
            )}
          </div>
          {points.length > 0 ? (
            <LineChart points={points} minSpan={2} />
          ) : (
            <p className="mt-3 text-xs text-[#7c8c86]">Nothing logged for this yet.</p>
          )}

          <ul className="mt-3 space-y-1.5">
            {[...measurements].reverse().slice(0, 5).map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#212b28] bg-[#131918] px-2.5 py-1.5 text-[11px] text-[#a3b3ad]"
              >
                <span>
                  <strong className="text-[#e6eeeb]">{dayLabel(m.date)}</strong>{" "}
                  {BODY_FIELDS.flatMap(({ id, label }) => {
                    const value = bodyValue(m, id, unit);
                    return value === undefined ? [] : [`${label} ${value} ${bodyUnit(id, unit)}`];
                  }).join(" · ")}
                </span>
                <button
                  type="button"
                  onClick={() => onDelete(m.id)}
                  aria-label={`Delete measurements from ${dayLabel(m.date)}`}
                  className="shrink-0 rounded-lg p-2 text-[#8c9a95] hover:text-[#f0838d]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
