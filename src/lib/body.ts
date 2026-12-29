import type { BodyField, Measurement, Unit } from "./types";
import { convertWeight } from "./utils";

export const BODY_FIELDS: { id: BodyField; label: string }[] = [
  { id: "weight", label: "Body weight" },
  { id: "waist", label: "Waist" },
  { id: "chest", label: "Chest" },
  { id: "arms", label: "Arms" },
  { id: "thighs", label: "Thighs" },
];

/** Lengths follow the weight unit: cm with kg, inches with lb. */
export function bodyUnit(field: BodyField, unit: Unit): string {
  if (field === "weight") return unit;
  return unit === "kg" ? "cm" : "in";
}

/** A measurement in the given unit, to one decimal. Undefined if it wasn't taken. */
export function bodyValue(m: Measurement, field: BodyField, unit: Unit): number | undefined {
  const value = m.values[field];
  if (value === undefined || m.unit === unit) return value;
  const converted =
    field === "weight"
      ? convertWeight(value, m.unit, unit)
      : unit === "lb"
        ? value / 2.54
        : value * 2.54;
  return Math.round(converted * 10) / 10;
}

export function localDate(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Add values to a day's entry, keeping what was already measured that day. */
export function mergeMeasurement(
  existing: Measurement | undefined,
  date: string,
  unit: Unit,
  values: Measurement["values"]
): Measurement {
  const merged: Measurement["values"] = {};
  for (const { id } of BODY_FIELDS) {
    const value = values[id] ?? (existing && bodyValue(existing, id, unit));
    if (value !== undefined) merged[id] = value;
  }
  // One entry per day, so two devices can't create duplicates
  return { id: `body_${date}`, date, unit, values: merged, updatedAt: new Date().toISOString() };
}
