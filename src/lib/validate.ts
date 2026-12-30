import type { SyncKind } from "./sync-types";
import type { BackupPayload } from "./types";
import { TECHNIQUE_META } from "./types";

type Rec = Record<string, unknown>;

const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const listOf = (v: unknown, check: (item: Rec) => boolean): v is Rec[] =>
  Array.isArray(v) && v.every((item) => isRec(item) && check(item));
const strings = (item: Rec, ...keys: string[]) =>
  keys.every((k) => typeof item[k] === "string");
const isTechnique = (v: unknown) =>
  typeof v === "string" && Object.hasOwn(TECHNIQUE_META, v);

const isEffort = (v: unknown) => v === "easy" || v === "moderate" || v === "intervals";
const isCardioPlan = (v: unknown) =>
  v == null ||
  (isRec(v) && strings(v, "type") && Number.isFinite(v.minutes) && isEffort(v.effort));
const isCardioLog = (v: unknown) =>
  v == null ||
  (isRec(v) &&
    strings(v, "type", "minutes") &&
    Number.isFinite(v.targetMinutes) &&
    isEffort(v.effort));

const CHECKS: Record<SyncKind, (item: Rec) => boolean> = {
  programs: (p) =>
    strings(p, "id", "name", "createdAt", "updatedAt") &&
    listOf(p.weekPhases, (w) => typeof w.week === "number") &&
    p.weekPhases.length > 0 &&
    listOf(
      p.days,
      (d) =>
        strings(d, "id", "name") &&
        isCardioPlan(d.cardio) &&
        listOf(
          d.groups,
          (g) =>
            strings(g, "id") &&
            isTechnique(g.technique) &&
            listOf(g.exercises, (e) => strings(e, "id", "name"))
        )
    ) &&
    p.days.length > 0,
  cycles: (c) =>
    strings(c, "id", "programId", "startDate") && typeof c.cycleNumber === "number",
  sessions: (s) =>
    strings(s, "id", "cycleId", "dayId", "startedAt", "updatedAt") &&
    typeof s.week === "number" &&
    isCardioLog(s.cardio) &&
    listOf(
      s.exercises,
      (e) =>
        strings(e, "exerciseId", "name") &&
        isTechnique(e.technique) &&
        listOf(e.sets, (st) => strings(st, "id", "weight", "reps"))
    ),
  settings: (s) => s.id === "settings",
  expenses: (e) =>
    strings(e, "id", "date", "category", "currency", "note", "updatedAt") &&
    /^[A-Z]{3}$/.test(String(e.currency)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(e.date)) &&
    typeof e.cents === "number" && Number.isSafeInteger(e.cents) && e.cents > 0,
  measurements: (m) =>
    strings(m, "id", "date", "updatedAt") &&
    (m.unit === "kg" || m.unit === "lb") &&
    isRec(m.values) &&
    Object.values(m.values).every((v) => typeof v === "number" && Number.isFinite(v)),
};

/** Whether the UI can safely render this record. */
export function isValidRecord(kind: SyncKind, data: unknown): boolean {
  return isRec(data) && CHECKS[kind](data);
}

/** Reject anything the UI could not render, before existing data is touched. */
export function isValidBackup(value: unknown): value is BackupPayload {
  return (
    isRec(value) &&
    listOf(value.programs, CHECKS.programs) &&
    value.programs.length > 0 &&
    listOf(value.cycles, CHECKS.cycles) &&
    listOf(value.sessions, CHECKS.sessions) &&
    (value.expenses === undefined || listOf(value.expenses, CHECKS.expenses)) &&
    (value.measurements === undefined || listOf(value.measurements, CHECKS.measurements)) &&
    (value.settings == null || isRec(value.settings))
  );
}
