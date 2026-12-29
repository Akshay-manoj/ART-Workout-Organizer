import type {
  AppSettings,
  BackupPayload,
  ProgramCycle,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import { TECHNIQUE_META } from "./types";
import {
  createDefaultPlanSlots,
  createInitialCycle,
  createSeedPrograms,
} from "./seed";

const DB_NAME = "art-workout-organiser-db";
const DB_VERSION = 1;
const LS_FALLBACK_KEY = "art-workout-organiser-fallback-v1";
/** Bump when adding a one-off migration to migrateState(). */
const MIGRATION_VERSION = 1;

const STORES = {
  programs: "programs",
  cycles: "cycles",
  sessions: "sessions",
  settings: "settings",
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

export interface HydratedState {
  programs: WorkoutProgram[];
  cycles: ProgramCycle[];
  sessions: WorkoutSession[];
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

function writeFallback(state: HydratedState): void {
  memoryFallback = state;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
    }
  } catch {
    // Keep memoryFallback when storage quota/access is blocked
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
      request.onblocked = () => fail(new Error("IndexedDB open blocked by another tab."));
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

function deleteOne(
  db: IDBDatabase,
  storeName: StoreName,
  key: IDBValidKey
): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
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
    migrationVersion: raw.settings?.migrationVersion,
  };

  return {
    programs: [...programs].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    cycles: [...cycles].sort((a, b) => b.cycleNumber - a.cycleNumber),
    sessions: [...raw.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    settings,
  };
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
} {
  let { programs, sessions, settings } = raw;
  let programsChanged = false;
  let sessionsChanged = false;

  // Gated so later edits to and deletions of built-in programs are respected
  if ((settings.migrationVersion ?? 0) < MIGRATION_VERSION) {
    const migrated = migrateSplitPrograms(programs, settings);
    programs = migrated.programs;
    programsChanged = migrated.changed;
    settings = { ...migrated.settings, migrationVersion: MIGRATION_VERSION };

    const kept = sessions.filter((s) => !isUntouchedDraft(s));
    sessionsChanged = kept.length !== sessions.length;
    sessions = kept;
  }

  if (sessions.some((s) => !s.unit)) {
    const unit = settings.unit ?? "kg";
    sessions = sessions.map((s) => (s.unit ? s : { ...s, unit }));
    sessionsChanged = true;
  }

  return {
    state: normalizeState({ ...raw, programs, sessions, settings }),
    programsChanged,
    sessionsChanged,
  };
}

/** Replace the full contents of the given stores in one all-or-nothing transaction. */
function replaceStores(
  db: IDBDatabase,
  data: Partial<Record<StoreName, { id: string }[]>>
): Promise<void> {
  return new Promise((resolve, reject) => {
    const names = Object.keys(data) as StoreName[];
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
          settings ??= stranded.settings;
        }

        if (programs.length === 0) programs = createSeedPrograms();
        if (cycles.length === 0) cycles = [createInitialCycle(programs[0])];

        const { state, programsChanged, sessionsChanged } = migrateState({
          programs,
          cycles,
          sessions,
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
            settings: [state.settings],
          });
        } else if (JSON.stringify(settings) !== JSON.stringify(state.settings)) {
          await putOne(db, STORES.settings, state.settings);
        }
        if (stranded) window.localStorage.removeItem(LS_FALLBACK_KEY);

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
  await withDB((db) => putOne(db, STORES.programs, program));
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
  await withDB((db) => deleteOne(db, STORES.programs, programId));
}

export async function saveCycle(cycle: ProgramCycle): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, cycles: upsert(state.cycles, cycle) });
    return;
  }
  await withDB((db) => putOne(db, STORES.cycles, cycle));
}

export async function saveSession(session: WorkoutSession): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, sessions: upsert(state.sessions, session) });
    return;
  }
  await withDB((db) => putOne(db, STORES.sessions, session));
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
  await withDB((db) => deleteOne(db, STORES.sessions, sessionId));
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (useFallbackStorage) {
    writeFallback({ ...readFallback(), settings });
    return;
  }
  await withDB((db) => putOne(db, STORES.settings, settings));
}

export async function exportDatabase(): Promise<BackupPayload> {
  const base = { version: 1 as const, exportedAt: new Date().toISOString() };
  if (useFallbackStorage) {
    const { programs, cycles, sessions, settings } = readFallback();
    return { ...base, programs, cycles, sessions, settings };
  }
  return withDB(async (db) => {
    const [programs, cycles, sessions, settings] = await Promise.all([
      getAll<WorkoutProgram>(db, STORES.programs),
      getAll<ProgramCycle>(db, STORES.cycles),
      getAll<WorkoutSession>(db, STORES.sessions),
      getOne<AppSettings>(db, STORES.settings, "settings"),
    ]);
    return { ...base, programs, cycles, sessions, settings: settings ?? null };
  });
}

/** Reject anything the UI could not render, before existing data is touched. */
export function isValidBackup(value: unknown): value is BackupPayload {
  type Rec = Record<string, unknown>;
  const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null;
  const listOf = (v: unknown, check: (item: Rec) => boolean) =>
    Array.isArray(v) && v.every((item) => isRec(item) && check(item));
  const strings = (item: Rec, ...keys: string[]) =>
    keys.every((k) => typeof item[k] === "string");
  const isTechnique = (v: unknown) => typeof v === "string" && Object.hasOwn(TECHNIQUE_META, v);

  if (!isRec(value)) return false;
  return (
    listOf(
      value.programs,
      (p) =>
        strings(p, "id", "name", "createdAt", "updatedAt") &&
        listOf(p.weekPhases, (w) => typeof w.week === "number") &&
        (p.weekPhases as unknown[]).length > 0 &&
        listOf(
          p.days,
          (d) =>
            strings(d, "id", "name") &&
            listOf(
              d.groups,
              (g) =>
                strings(g, "id") &&
                isTechnique(g.technique) &&
                listOf(g.exercises, (e) => strings(e, "id", "name"))
            )
        ) &&
        (p.days as unknown[]).length > 0
    ) &&
    (value.programs as unknown[]).length > 0 &&
    listOf(value.cycles, (c) => strings(c, "id", "programId", "startDate")) &&
    listOf(
      value.sessions,
      (s) =>
        strings(s, "id", "cycleId", "dayId", "startedAt") &&
        listOf(
          s.exercises,
          (e) =>
            strings(e, "exerciseId", "name") &&
            isTechnique(e.technique) &&
            listOf(e.sets, (st) => strings(st, "id", "weight", "reps"))
        )
    ) &&
    (value.settings == null || isRec(value.settings))
  );
}

export async function importDatabase(payload: BackupPayload): Promise<HydratedState> {
  if (!isValidBackup(payload)) throw new Error("Invalid backup file format.");

  // Migrate up front so old backups are upgraded and the write is a single transaction
  const { state } = migrateState({
    programs: payload.programs,
    cycles: payload.cycles,
    sessions: payload.sessions,
    settings: payload.settings ?? buildDefaultState().settings,
  });

  if (useFallbackStorage) {
    writeFallback(state);
  } else {
    await withDB((db) =>
      replaceStores(db, {
        programs: state.programs,
        cycles: state.cycles,
        sessions: state.sessions,
        settings: [state.settings],
      })
    );
  }
  return state;
}
