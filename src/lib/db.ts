import type {
  AppSettings,
  BackupPayload,
  Measurement,
  Expense,
  ProgramCycle,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import {
  SYNC_KINDS,
  type SyncKind,
  type SyncRecord,
  type SyncResponse,
} from "./sync-types";
import { cleanTrainingDays } from "./schedule";
import { isValidBackup, isValidRecord } from "./validate";
import {
  createDefaultPlanSlots,
  createInitialCycle,
  createSeedPrograms,
} from "./seed";

const DB_NAME = "art-workout-organiser-db";
const DB_VERSION = 4;
const LS_FALLBACK_KEY = "art-workout-organiser-fallback-v1";
/** Bump when adding a one-off migration to migrateState(). */
const MIGRATION_VERSION = 2;

const STORES = {
  programs: "programs",
  cycles: "cycles",
  sessions: "sessions",
  settings: "settings",
  measurements: "measurements",
  expenses: "expenses",
  /** Records changed on this device and not yet uploaded: { kind, id, updatedAt } */
  outbox: "outbox",
  /** Which account this device syncs with, and how far it has pulled */
  meta: "meta",
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

export interface HydratedState {
  programs: WorkoutProgram[];
  cycles: ProgramCycle[];
  sessions: WorkoutSession[];
  measurements: Measurement[];
  expenses: Expense[];
  settings: AppSettings;
}

let dbPromise: Promise<IDBDatabase> | null = null;
let useFallbackStorage = false;
let memoryFallback: HydratedState | null = null;
let initPromise: Promise<HydratedState> | null = null;

function buildDefaultState(): HydratedState {
  const programs = createSeedPrograms();
  const initialCycle = createInitialCycle(programs[0]);
  const settings: AppSettings = {
    id: "settings",
    unit: "kg",
    activeCycleId: initialCycle.id,
    selectedWeek: 1,
    selectedDayId: programs[0].days[0]?.id ?? "",
    soundEnabled: true,
    autoRestTimer: true,
    planSlots: createDefaultPlanSlots(),
  };
  return {
    programs,
    cycles: [initialCycle],
    sessions: [],
    measurements: [],
    expenses: [],
    settings,
  };
}

function readFallback(): HydratedState {
  if (memoryFallback) return memoryFallback;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HydratedState>;
        if (Array.isArray(parsed.programs) && parsed.programs.length > 0) {
          const def = buildDefaultState();
          const programs = parsed.programs;
          const cycles =
            Array.isArray(parsed.cycles) && parsed.cycles.length > 0
              ? parsed.cycles
              : [createInitialCycle(programs[0])];
          const sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
          const activeCycle =
            cycles.find((c) => c.id === parsed.settings?.activeCycleId) ??
            cycles.find((c) => c.status === "active") ??
            cycles[0];
          const activeProgram =
            programs.find((p) => p.id === activeCycle.programId) ?? programs[0];
          const validDayId = activeProgram.days.some(
            (d) => d.id === parsed.settings?.selectedDayId
          )
            ? parsed.settings!.selectedDayId
            : activeProgram.days[0]?.id ?? "";

          memoryFallback = {
            programs,
            cycles,
            sessions,
            measurements: Array.isArray(parsed.measurements) ? parsed.measurements : [],
            expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
            settings: {
              ...def.settings,
              ...parsed.settings,
              id: "settings",
              activeCycleId: activeCycle.id,
              selectedDayId: validDayId,
            },
          };
          return memoryFallback;
        }
      }
    }
  } catch {
    // Ignore localStorage read errors (e.g., restricted sandbox/private mode)
  }
  memoryFallback = buildDefaultState();
  writeFallback(memoryFallback);
  return memoryFallback;
}

let temporaryStorage = false;
const storageListeners = new Set<() => void>();

export function subscribeStorage(listener: () => void): () => void {
  storageListeners.add(listener);
  return () => storageListeners.delete(listener);
}

export function hasTemporaryStorage(): boolean {
  return temporaryStorage;
}

function writeFallback(state: HydratedState): void {
  memoryFallback = state;
  let saved = false;
  try {
    window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    saved = true;
  } catch {
    // Keep the current state available for export even when storage fails.
  }
  if (temporaryStorage === saved) {
    temporaryStorage = !saved;
    storageListeners.forEach((listener) => listener());
  }
}

function openDB(): Promise<IDBDatabase> {
  if (useFallbackStorage) {
    return Promise.reject(new Error("Using localStorage fallback."));
  }
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB unavailable."));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      dbPromise = null;
      reject(err instanceof Error ? err : new Error("Failed to open IndexedDB."));
    };

    // Never hang indefinitely if browser blocks or delays IndexedDB open
    const timer = setTimeout(() => {
      fail(new Error("IndexedDB open timed out."));
    }, 5000);

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORES.programs)) {
            db.createObjectStore(STORES.programs, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.cycles)) {
            db.createObjectStore(STORES.cycles, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.sessions)) {
            const sStore = db.createObjectStore(STORES.sessions, { keyPath: "id" });
            sStore.createIndex("cycleId", "cycleId", { unique: false });
            sStore.createIndex("dayId", "dayId", { unique: false });
            sStore.createIndex("startedAt", "startedAt", { unique: false });
            sStore.createIndex("status", "status", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.settings)) {
            db.createObjectStore(STORES.settings, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.measurements)) {
            db.createObjectStore(STORES.measurements, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.expenses)) {
            db.createObjectStore(STORES.expenses, { keyPath: "id" });
          }
          if (!db.objectStoreNames.contains(STORES.outbox)) {
            db.createObjectStore(STORES.outbox, { keyPath: ["kind", "id"] });
          }
          if (!db.objectStoreNames.contains(STORES.meta)) {
            db.createObjectStore(STORES.meta, { keyPath: "id" });
          }
        } catch (err) {
          fail(err);
        }
      };

      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        clearTimeout(timer);
        const db = request.result;
        // Mobile browsers may drop the connection in the background; reopen on next use
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => fail(request.error);
      // If another tab holds an older version open, wait; the timeout above still applies
    } catch (err) {
      fail(err);
    }
  });

  return dbPromise;
}

/** Run an operation, reopening once if the cached connection was closed under us. */
async function withDB<T>(op: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDB();
  try {
    return await op(db);
  } catch (err) {
    if (!(err instanceof DOMException) || err.name !== "InvalidStateError") throw err;
    dbPromise = null;
    return op(await openDB());
  }
}

function getAll<T>(db: IDBDatabase, storeName: StoreName): Promise<T[]> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted."));
      tx.onerror = () => reject(tx.error ?? new Error("Transaction failed."));
    } catch (err) {
      reject(err);
    }
  });
}

function getOne<T>(
  db: IDBDatabase,
  storeName: StoreName,
  key: IDBValidKey
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted."));
      tx.onerror = () => reject(tx.error ?? new Error("Transaction failed."));
    } catch (err) {
      reject(err);
    }
  });
}

function putOne<T>(db: IDBDatabase, storeName: StoreName, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const req = store.put(value);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted."));
      tx.onerror = () => reject(tx.error ?? new Error("Transaction failed."));
    } catch (err) {
      reject(err);
    }
  });
}

function migrateSplitPrograms(
  programs: WorkoutProgram[],
  settings: AppSettings
): { programs: WorkoutProgram[]; settings: AppSettings; changed: boolean } {
  let changed = false;
  const seeds = createSeedPrograms();
  const seedMap = new Map(seeds.map((s) => [s.id, s]));

  const nextPrograms = [...programs]
    .filter((p) => {
      if (p.id === "prog_arnold_4wk") {
        changed = true;
        return false;
      }
      return true;
    })
    .map((p) => {
      // Never replace a program the user has edited
      if (p.updatedAt !== p.createdAt) return p;
      const serialized = JSON.stringify(p.days);
      if (
        p.id === "prog_pplul_4wk" &&
        (p.days.some((d) => d.id === "day_legs" || d.id === "day_lower") ||
          serialized.includes("Lying Leg Curl") ||
          !serialized.includes("Barbell Deadlift"))
      ) {
        changed = true;
        return seedMap.get("prog_pplul_4wk")!;
      }
      if (
        p.id === "prog_golden_era_4wk" &&
        (p.days.some((d) => d.id === "ge_legs") ||
          serialized.includes("Lying Leg Curl") ||
          !serialized.includes("Barbell Deadlift"))
      ) {
        changed = true;
        return seedMap.get("prog_golden_era_4wk")!;
      }
      return p;
    });

  // Ensure all 5 programs of the 20-week rotation exist
  for (const seed of seeds) {
    if (!nextPrograms.some((p) => p.id === seed.id)) {
      nextPrograms.push(seed);
      changed = true;
    }
  }

  let selectedDayId = settings.selectedDayId;
  if (selectedDayId === "day_legs") {
    selectedDayId = "day_quads";
    changed = true;
  } else if (selectedDayId === "day_lower") {
    selectedDayId = "day_hams_glutes";
    changed = true;
  } else if (selectedDayId === "ge_legs") {
    selectedDayId = "ge_quads";
    changed = true;
  }

  const defaultSlots = createDefaultPlanSlots();
  let planSlots =
    Array.isArray(settings.planSlots) && settings.planSlots.length === 5
      ? settings.planSlots
      : defaultSlots;
  if (
    !settings.planSlots ||
    settings.planSlots.length !== 5 ||
    planSlots.some((s) => s.programId === "prog_arnold_4wk")
  ) {
    planSlots = planSlots.map((slot) =>
      slot.programId === "prog_arnold_4wk"
        ? { ...slot, programId: defaultSlots[1].programId }
        : slot
    );
    changed = true;
  }

  return {
    programs: nextPrograms,
    settings: { ...settings, selectedDayId, planSlots },
    changed,
  };
}

function normalizeState(raw: HydratedState): HydratedState {
  const programs =
    raw.programs.length > 0 ? raw.programs : createSeedPrograms();
  const cycles =
    raw.cycles.length > 0 ? raw.cycles : [createInitialCycle(programs[0])];

  const activeCycle =
    cycles.find((c) => c.id === raw.settings?.activeCycleId) ??
    cycles.find((c) => c.status === "active") ??
    cycles[0];

  const activeProgram =
    programs.find((p) => p.id === activeCycle.programId) ?? programs[0];

  const validDayId = activeProgram.days.some(
    (d) => d.id === raw.settings?.selectedDayId
  )
    ? raw.settings.selectedDayId
    : activeProgram.days[0]?.id ?? "";

  const settings: AppSettings = {
    id: "settings",
    unit: raw.settings?.unit ?? "kg",
    activeCycleId: activeCycle.id,
    selectedWeek: raw.settings?.selectedWeek ?? 1,
    selectedDayId: validDayId,
    soundEnabled: raw.settings?.soundEnabled ?? true,
    autoRestTimer: raw.settings?.autoRestTimer ?? true,
    planSlots:
      Array.isArray(raw.settings?.planSlots) && raw.settings.planSlots.length === 5
        ? raw.settings.planSlots
        : createDefaultPlanSlots(),
    swaps: raw.settings?.swaps,
    trainingDays: cleanTrainingDays(raw.settings?.trainingDays),
    exercisePrefs: raw.settings?.exercisePrefs,
    migrationVersion: raw.settings?.migrationVersion,
  };

  return {
    programs: [...programs].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    cycles: [...cycles].sort((a, b) => b.cycleNumber - a.cycleNumber),
    sessions: [...raw.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    measurements: [...raw.measurements].sort((a, b) => a.date.localeCompare(b.date)),
    expenses: [...raw.expenses].sort((a, b) => a.date.localeCompare(b.date)),
    settings,
  };
}

/**
 * Bring starter programs the user never edited up to date with this version of the app.
 * Runs on every load because sync can bring back an older copy from another device.
 */
function refreshStarterPrograms(programs: WorkoutProgram[]): {
  programs: WorkoutProgram[];
  refreshed: WorkoutProgram[];
} {
  const seeds = new Map(createSeedPrograms().map((s) => [s.id, s]));
  const refreshed: WorkoutProgram[] = [];
  const next = programs.map((p) => {
    const seed = seeds.get(p.id);
    if (!seed || p.updatedAt !== p.createdAt) return p;
    const current = { ...seed, createdAt: p.createdAt, updatedAt: p.updatedAt };
    if (JSON.stringify(current) === JSON.stringify(p)) return p;
    refreshed.push(current);
    return current;
  });
  return { programs: next, refreshed };
}

/** A draft older versions auto-saved just because a day was viewed. */
function isUntouchedDraft(s: WorkoutSession): boolean {
  return (
    s.status === "in_progress" &&
    s.updatedAt === s.startedAt &&
    !s.notes &&
    !s.exercises.some((ex) => ex.sets.some((st) => st.completed))
  );
}

/** Apply pending one-off migrations, then normalize. Pure: callers persist the result. */
function migrateState(raw: HydratedState): {
  state: HydratedState;
  programsChanged: boolean;
  sessionsChanged: boolean;
  refreshedPrograms: WorkoutProgram[];
} {
  let { programs, sessions, settings } = raw;
  let programsChanged = false;
  let sessionsChanged = false;

  // Gated so later edits to and deletions of built-in programs are respected
  const version = settings.migrationVersion ?? 0;
  if (version < 1) {
    const migrated = migrateSplitPrograms(programs, settings);
    programs = migrated.programs;
    programsChanged = migrated.changed;
    settings = migrated.settings;

    const kept = sessions.filter((s) => !isUntouchedDraft(s));
    sessionsChanged = kept.length !== sessions.length;
    sessions = kept;
  }

  // Version 1 stored its Monday-Saturday default; the default is now Monday-Friday
  if (version < 2 && settings.trainingDays?.join() === "1,2,3,4,5,6") {
    settings = { ...settings, trainingDays: undefined };
  }
  if (version < MIGRATION_VERSION) settings = { ...settings, migrationVersion: MIGRATION_VERSION };

  const { programs: current, refreshed: refreshedPrograms } = refreshStarterPrograms(programs);
  programs = current;

  if (sessions.some((s) => !s.unit)) {
    const unit = settings.unit ?? "kg";
    sessions = sessions.map((s) => (s.unit ? s : { ...s, unit }));
    sessionsChanged = true;
  }

  return {
    state: normalizeState({ ...raw, programs, sessions, settings }),
    programsChanged,
    sessionsChanged,
    refreshedPrograms,
  };
}

/** Replace the full contents of the given stores in one all-or-nothing transaction. */
function replaceStores(
  db: IDBDatabase,
  data: Partial<Record<SyncKind, { id: string }[]>>
): Promise<void> {
  return new Promise((resolve, reject) => {
    const names = Object.keys(data) as SyncKind[];
    const tx = db.transaction(names, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted."));
    try {
      for (const name of names) {
        const store = tx.objectStore(name);
        store.clear();
        for (const item of data[name] ?? []) store.put(item);
      }
    } catch (err) {
      tx.abort();
      reject(err);
    }
  });
}

/** Data written to localStorage during a launch where IndexedDB could not be opened. */
function readStrandedFallback(): HydratedState | null {
  try {
    const raw = window.localStorage.getItem(LS_FALLBACK_KEY);
    const parsed = raw ? (JSON.parse(raw) as HydratedState) : null;
    return parsed &&
      Array.isArray(parsed.programs) &&
      Array.isArray(parsed.cycles) &&
      Array.isArray(parsed.sessions)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function mergeById<T extends { id: string }>(
  base: T[],
  extra: T[],
  shouldTake: (candidate: T, current: T | undefined) => boolean
): T[] {
  const merged = new Map(base.map((item) => [item.id, item]));
  for (const item of extra) {
    if (shouldTake(item, merged.get(item.id))) merged.set(item.id, item);
  }
  return [...merged.values()];
}

export async function loadAndSeedDatabase(): Promise<HydratedState> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      return await withDB(async (db) => {
        let programs = await getAll<WorkoutProgram>(db, STORES.programs);
        let cycles = await getAll<ProgramCycle>(db, STORES.cycles);
        let sessions = await getAll<WorkoutSession>(db, STORES.sessions);
        let measurements = await getAll<Measurement>(db, STORES.measurements);
        let expenses = await getAll<Expense>(db, STORES.expenses);
        let settings = await getOne<AppSettings>(db, STORES.settings, "settings");
        const isFirstRun = programs.length === 0 || cycles.length === 0 || !settings;

        const stranded = readStrandedFallback();
        if (stranded) {
          const seedIds = new Set(createSeedPrograms().map((p) => p.id));
          const hadPrograms = programs.length > 0;
          const strandedUnit = stranded.settings?.unit ?? "kg";
          programs = mergeById(programs, stranded.programs, (p, cur) => {
            if (cur) return p.updatedAt !== p.createdAt && p.updatedAt > cur.updatedAt;
            return !hadPrograms || !seedIds.has(p.id) || p.updatedAt !== p.createdAt;
          });
          cycles = mergeById(cycles, stranded.cycles, (_, cur) => !cur);
          sessions = mergeById(
            sessions,
            stranded.sessions.map((s) => ({ ...s, unit: s.unit ?? strandedUnit })),
            (s, cur) => !cur || s.updatedAt > cur.updatedAt
          );
          measurements = mergeById(
            measurements,
            stranded.measurements ?? [],
            (m, cur) => !cur || m.updatedAt > cur.updatedAt
          );
          expenses = mergeById(
            expenses,
            stranded.expenses ?? [],
            (m, cur) => !cur || m.updatedAt > cur.updatedAt
          );
          settings ??= stranded.settings;
        }

        if (programs.length === 0) programs = createSeedPrograms();
        if (cycles.length === 0) cycles = [createInitialCycle(programs[0])];

        const { state, programsChanged, sessionsChanged, refreshedPrograms } = migrateState({
          programs,
          cycles,
          sessions,
          measurements,
          expenses,
          settings: settings ?? {
            ...buildDefaultState().settings,
            activeCycleId: cycles[0].id,
          },
        });

        if (isFirstRun || stranded || programsChanged || sessionsChanged) {
          await replaceStores(db, {
            programs: state.programs,
            cycles: state.cycles,
            sessions: state.sessions,
            measurements: state.measurements,
            expenses: state.expenses,
            settings: [state.settings],
          });
        } else {
          for (const p of refreshedPrograms) await putOne(db, STORES.programs, p);
          if (JSON.stringify(settings) !== JSON.stringify(state.settings)) {
            await putOne(db, STORES.settings, state.settings);
          }
        }
        if (stranded) {
          await runTx(db, ALL_STORES, enqueueEverything);
          window.localStorage.removeItem(LS_FALLBACK_KEY);
        }

        return state;
      });
    } catch {
      // Fall back to localStorage/in-memory so the app never hangs on loading.
      // Only decided here: switching stores mid-session would split the user's data.
      useFallbackStorage = true;
      const { state } = migrateState(readFallback());
      writeFallback(state);
      return state;
    } finally {
      // Allow future explicit reloads (e.g., after import/reset) to re-read DB
      initPromise = null;
    }
  })();

  return initPromise;
}

// --- Change tracking for cloud sync ---------------------------------------------------

const ALL_STORES = Object.values(STORES);

interface OutboxEntry {
  kind: SyncKind;
  id: string;
  updatedAt: number;
}

interface SyncMeta {
  id: "sync";
  userId: string;
  cursor: number;
}

function req<T>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T);
    request.onerror = () => reject(request.error);
  });
}

/** Run fn in one all-or-nothing transaction. fn may only await requests on that transaction. */
async function runTx<T>(
  db: IDBDatabase,
  stores: StoreName[],
  fn: (tx: IDBTransaction) => T | Promise<T>
): Promise<T> {
  const tx = db.transaction(stores, "readwrite");
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted."));
  });
  done.catch(() => undefined);
  let result: T;
  try {
    result = await fn(tx);
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // Already finished
    }
    throw err;
  }
  await done;
  return result;
}

let localChangeListener: (() => void) | null = null;

export function onLocalChange(listener: () => void): () => void {
  localChangeListener = listener;
  return () => {
    if (localChangeListener === listener) localChangeListener = null;
  };
}

function notifyLocalChange(): void {
  localChangeListener?.();
}

/** Mark a record for upload, in the same transaction as the write itself. */
function track(tx: IDBTransaction, kind: SyncKind, id: string, updatedAt = Date.now()): void {
  const entry: OutboxEntry = { kind, id, updatedAt };
  tx.objectStore(STORES.outbox).put(entry);
}

async function saveTracked(kind: SyncKind, item: { id: string }): Promise<void> {
  await withDB((db) =>
    runTx(db, [kind, STORES.outbox], (tx) => {
      tx.objectStore(kind).put(item);
      track(tx, kind, item.id);
    })
  );
  notifyLocalChange();
}

async function removeTracked(kind: SyncKind, id: string): Promise<void> {
  await withDB((db) =>
    runTx(db, [kind, STORES.outbox], (tx) => {
      tx.objectStore(kind).delete(id);
      track(tx, kind, id);
    })
  );
  notifyLocalChange();
}

/** The settings worth sharing. Which week/day is on screen stays per device. */
function sharedSettings(s: AppSettings): string {
  return JSON.stringify([
    s.unit,
    s.activeCycleId,
    s.soundEnabled,
    s.autoRestTimer,
    s.planSlots,
    s.swaps,
    s.trainingDays,
    s.exercisePrefs,
    s.migrationVersion,
  ]);
}

/**
 * When existing data was last really edited. Untouched defaults rank lowest, so a new
 * device's starter programs never overwrite an account's history.
 */
function naturalTimestamp(kind: SyncKind, item: unknown): number {
  const at = (iso?: string) => (iso && Date.parse(iso)) || 0;
  if (kind === "sessions") return at((item as WorkoutSession).updatedAt);
  if (kind === "measurements") return at((item as Measurement).updatedAt);
  if (kind === "expenses") return at((item as Expense).updatedAt);
  if (kind === "cycles") return at((item as ProgramCycle).endDate) || 1;
  if (kind === "programs") {
    const p = item as WorkoutProgram;
    return p.updatedAt === p.createdAt ? 0 : at(p.updatedAt);
  }
  return 0;
}

/** Queue everything on the device that isn't queued already. */
async function enqueueEverything(tx: IDBTransaction): Promise<void> {
  for (const kind of SYNC_KINDS) {
    const items = await req<{ id: string }[]>(tx.objectStore(kind).getAll());
    for (const item of items) {
      const queued = await req(tx.objectStore(STORES.outbox).get([kind, item.id]));
      if (!queued) track(tx, kind, item.id, naturalTimestamp(kind, item));
    }
  }
}

export function canSync(): boolean {
  return !useFallbackStorage;
}

export async function getSyncMeta(): Promise<{ userId: string; cursor: number } | null> {
  if (useFallbackStorage) return null;
  return (await withDB((db) => getOne<SyncMeta>(db, STORES.meta, "sync"))) ?? null;
}

/** Attach this device to an account for the first time, merging what is already on it. */
export async function linkAccount(userId: string): Promise<void> {
  await withDB((db) =>
    runTx(db, ALL_STORES, async (tx) => {
      tx.objectStore(STORES.outbox).clear();
      await enqueueEverything(tx);
      const meta: SyncMeta = { id: "sync", userId, cursor: 0 };
      tx.objectStore(STORES.meta).put(meta);
    })
  );
}

/** Attach this device to a different account, discarding the previous account's local data. */
export async function resetForAccount(userId: string): Promise<void> {
  await withDB((db) =>
    runTx(db, ALL_STORES, (tx) => {
      for (const name of ALL_STORES) tx.objectStore(name).clear();
      const meta: SyncMeta = { id: "sync", userId, cursor: 0 };
      tx.objectStore(STORES.meta).put(meta);
    })
  );
}

/** Forget the account and everything it had on this device. */
export async function wipeDevice(): Promise<void> {
  if (useFallbackStorage) {
    writeFallback(buildDefaultState());
    return;
  }
  await withDB((db) =>
    runTx(db, ALL_STORES, (tx) => {
      for (const name of ALL_STORES) tx.objectStore(name).clear();
    })
  );
}

/** Queue starter data an account doesn't have yet. */
export async function enqueueMissing(): Promise<void> {
  await withDB((db) => runTx(db, ALL_STORES, enqueueEverything));
}

/** The next batch of local changes to upload. */
export async function readOutbox(
  maxCount: number,
  maxChars: number,
  skipped: ReadonlySet<string> = new Set()
): Promise<SyncRecord[]> {
  return withDB((db) =>
    runTx(db, ALL_STORES, async (tx) => {
      const entries = await req<OutboxEntry[]>(
        tx.objectStore(STORES.outbox).getAll(null, skipped.size > 0 ? undefined : maxCount)
      );
      const batch: SyncRecord[] = [];
      let chars = 0;
      for (const entry of entries) {
        if (batch.length >= maxCount) break;
        if (skipped.has(`${entry.kind}:${entry.id}`)) continue;
        const data = (await req(tx.objectStore(entry.kind).get(entry.id))) ?? null;
        chars += JSON.stringify(data).length;
        if (batch.length > 0 && chars > maxChars) break;
        batch.push({ ...entry, data });
      }
      return batch;
    })
  );
}

/** Store a sync response. Returns true if anything on this device changed. */
export async function applySync(
  userId: string,
  pushed: SyncRecord[],
  response: SyncResponse,
  rejected: ReadonlySet<string>
): Promise<boolean> {
  const keyOf = (r: { kind: string; id: string }) => `${r.kind}:${r.id}`;
  const pushedAt = new Map(pushed.map((r) => [keyOf(r), r.updatedAt]));

  return withDB((db) =>
    runTx(db, ALL_STORES, async (tx) => {
      const outbox = tx.objectStore(STORES.outbox);
      const queued = new Map(
        (await req<OutboxEntry[]>(outbox.getAll())).map((e) => [keyOf(e), e.updatedAt])
      );

      // Uploaded, unless edited again while the request was in flight
      for (const record of pushed) {
        const key = keyOf(record);
        if (rejected.has(key) || queued.get(key) !== record.updatedAt) continue;
        outbox.delete([record.kind, record.id]);
        queued.delete(key);
      }

      let changed = false;
      for (const record of response.records) {
        const key = keyOf(record);
        if (rejected.has(key)) continue;
        if (pushedAt.get(key) === record.updatedAt) continue; // our own change echoed back
        const localEdit = queued.get(key);
        if (localEdit !== undefined && localEdit > record.updatedAt) continue;

        const store = tx.objectStore(record.kind);
        if (record.data === null) {
          store.delete(record.id);
        } else if (!isValidRecord(record.kind, record.data)) {
          continue;
        } else if (record.kind === "settings") {
          const remote = record.data as AppSettings;
          const local = await req<AppSettings | undefined>(store.get("settings"));
          store.put(
            local && local.activeCycleId === remote.activeCycleId
              ? {
                  ...remote,
                  selectedWeek: local.selectedWeek,
                  selectedDayId: local.selectedDayId,
                }
              : remote
          );
        } else {
          store.put(record.data);
        }
        outbox.delete([record.kind, record.id]);
        changed = true;
      }

      const metaStore = tx.objectStore(STORES.meta);
      const meta = await req<SyncMeta | undefined>(metaStore.get("sync"));
      if (meta?.userId !== userId) throw new Error("Account changed during sync.");
      metaStore.put({ ...meta, cursor: Math.max(meta.cursor, response.cursor) });
      return changed;
    })
  );
}

function upsert<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((i) => i.id === item.id)
    ? items.map((i) => (i.id === item.id ? item : i))
    : [...items, item];
}

// Writes reject on failure so the UI can tell the user their data was not saved.

export async function saveProgram(program: WorkoutProgram): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, programs: upsert(state.programs, program) });
    return;
  }
  await saveTracked("programs", program);
}

export async function removeProgram(programId: string): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({
      ...state,
      programs: state.programs.filter((p) => p.id !== programId),
    });
    return;
  }
  await removeTracked("programs", programId);
}

export async function saveCycle(cycle: ProgramCycle): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, cycles: upsert(state.cycles, cycle) });
    return;
  }
  await saveTracked("cycles", cycle);
}

export async function saveSession(session: WorkoutSession): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, sessions: upsert(state.sessions, session) });
    return;
  }
  await saveTracked("sessions", session);
}

export async function removeSession(sessionId: string): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({
      ...state,
      sessions: state.sessions.filter((s) => s.id !== sessionId),
    });
    return;
  }
  await removeTracked("sessions", sessionId);
}

export async function saveMeasurement(measurement: Measurement): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, measurements: upsert(state.measurements, measurement) });
    return;
  }
  await saveTracked("measurements", measurement);
}

export async function removeMeasurement(id: string): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, measurements: state.measurements.filter((m) => m.id !== id) });
    return;
  }
  await removeTracked("measurements", id);
}
export async function saveExpense(expense: Expense): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, expenses: upsert(state.expenses, expense) });
    return;
  }
  await saveTracked("expenses", expense);
}

export async function removeExpense(id: string): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, expenses: state.expenses.filter((m) => m.id !== id) });
    return;
  }
  await removeTracked("expenses", id);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (useFallbackStorage) {
    writeFallback({ ...readFallback(), settings });
    return;
  }
  let changed = false;
  await withDB((db) =>
    runTx(db, [STORES.settings, STORES.outbox], async (tx) => {
      const store = tx.objectStore(STORES.settings);
      const current = await req<AppSettings | undefined>(store.get("settings"));
      changed = !current || sharedSettings(current) !== sharedSettings(settings);
      store.put(settings);
      if (changed) track(tx, "settings", "settings");
    })
  );
  if (changed) notifyLocalChange();
}

export async function exportDatabase(): Promise<BackupPayload> {
  const base = { version: 1 as const, exportedAt: new Date().toISOString() };
  if (useFallbackStorage) {
    return { ...base, ...readFallback() };
  }
  return withDB(async (db) => {
    const [programs, cycles, sessions, measurements, expenses, settings] = await Promise.all([
      getAll<WorkoutProgram>(db, STORES.programs),
      getAll<ProgramCycle>(db, STORES.cycles),
      getAll<WorkoutSession>(db, STORES.sessions),
      getAll<Measurement>(db, STORES.measurements),
      getAll<Expense>(db, STORES.expenses),
      getOne<AppSettings>(db, STORES.settings, "settings"),
    ]);
    return { ...base, programs, cycles, sessions, measurements, expenses, settings: settings ?? null };
  });
}

export async function importDatabase(payload: BackupPayload): Promise<HydratedState> {
  if (!isValidBackup(payload)) throw new Error("Invalid backup file format.");

  // Older backups don't know about measurements, so keep the ones here
  const measurements = payload.measurements ?? (await exportDatabase()).measurements ?? [];
  const expenses = payload.expenses ?? (await exportDatabase()).expenses ?? [];

  // Migrate up front so old backups are upgraded and the write is a single transaction
  const { state } = migrateState({
    programs: payload.programs,
    cycles: payload.cycles,
    sessions: payload.sessions,
    measurements,
    expenses,
    settings: payload.settings ?? buildDefaultState().settings,
  });

  if (useFallbackStorage) {
    writeFallback(state);
  } else {
    const data: Record<SyncKind, { id: string }[]> = {
      programs: state.programs,
      cycles: state.cycles,
      sessions: state.sessions,
      measurements: state.measurements,
      expenses: state.expenses,
      settings: [state.settings],
    };
    await withDB((db) =>
      runTx(db, ALL_STORES, async (tx) => {
        for (const kind of SYNC_KINDS) {
          const store = tx.objectStore(kind);
          // Tracking the old ids too uploads deletions for anything the backup lacks
          for (const id of await req<string[]>(store.getAllKeys())) track(tx, kind, id);
          store.clear();
          for (const item of data[kind]) {
            store.put(item);
            track(tx, kind, item.id);
          }
        }
      })
    );
    notifyLocalChange();
  }
  return state;
}
