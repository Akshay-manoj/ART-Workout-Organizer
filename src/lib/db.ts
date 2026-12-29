import type {
  AppSettings,
  BackupPayload,
  ProgramCycle,
  WorkoutProgram,
  WorkoutSession,
} from "./types";
import {
  createDefaultPlanSlots,
  createInitialCycle,
  createSeedPrograms,
} from "./seed";

const DB_NAME = "art-workout-organiser-db";
const DB_VERSION = 1;
const LS_FALLBACK_KEY = "art-workout-organiser-fallback-v1";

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
    useFallbackStorage = true;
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
      useFallbackStorage = true;
      reject(err instanceof Error ? err : new Error("Failed to open IndexedDB."));
    };

    // Never hang indefinitely if browser blocks or delays IndexedDB open
    const timer = setTimeout(() => {
      fail(new Error("IndexedDB open timed out."));
    }, 2000);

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
        resolve(request.result);
      };

      request.onerror = () => fail(request.error);
      request.onblocked = () => fail(new Error("IndexedDB open blocked by another tab."));
    } catch (err) {
      fail(err);
    }
  });

  return dbPromise;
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
      slot.programId === "prog_arnold_4wk" ? defaultSlots[1] : slot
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
  };

  return {
    programs: [...programs].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    cycles: [...cycles].sort((a, b) => b.cycleNumber - a.cycleNumber),
    sessions: [...raw.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    settings,
  };
}

export async function loadAndSeedDatabase(): Promise<HydratedState> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const db = await openDB();
      let programs = await getAll<WorkoutProgram>(db, STORES.programs);
      let cycles = await getAll<ProgramCycle>(db, STORES.cycles);
      let sessions = await getAll<WorkoutSession>(db, STORES.sessions);
      const existingSettings = await getOne<AppSettings>(
        db,
        STORES.settings,
        "settings"
      );

      if (programs.length === 0) {
        programs = createSeedPrograms();
        for (const p of programs) {
          await putOne(db, STORES.programs, p);
        }
      }

      if (cycles.length === 0) {
        const initialCycle = createInitialCycle(programs[0]);
        cycles = [initialCycle];
        await putOne(db, STORES.cycles, initialCycle);
      }

      const seedSettings: AppSettings = existingSettings ?? {
        id: "settings",
        unit: "kg",
        activeCycleId: cycles[0].id,
        selectedWeek: 1,
        selectedDayId: programs[0].days[0]?.id ?? "",
        soundEnabled: true,
        autoRestTimer: true,
      };

      const migrated = migrateSplitPrograms(programs, seedSettings);
      if (migrated.changed) {
        programs = migrated.programs;
        await deleteOne(db, STORES.programs, "prog_arnold_4wk").catch(() => undefined);
        for (const p of programs) {
          await putOne(db, STORES.programs, p);
        }
        // Drop empty unstarted draft sessions for migrated days so the fresh program shows immediately
        const staleDrafts = sessions.filter(
          (s) =>
            s.status === "in_progress" &&
            !s.exercises.some((ex) => ex.sets.some((st) => st.completed))
        );
        for (const draft of staleDrafts) {
          await deleteOne(db, STORES.sessions, draft.id);
        }
        const staleIds = new Set(staleDrafts.map((s) => s.id));
        sessions = sessions.filter((s) => !staleIds.has(s.id));
      }

      const normalized = normalizeState({
        programs,
        cycles,
        sessions,
        settings: migrated.settings,
      });

      if (
        migrated.changed ||
        !existingSettings ||
        existingSettings.activeCycleId !== normalized.settings.activeCycleId ||
        existingSettings.selectedDayId !== normalized.settings.selectedDayId
      ) {
        await putOne(db, STORES.settings, normalized.settings);
      }

      return normalized;
    } catch {
      // Seamless fallback to localStorage/in-memory so app never hangs on loading
      useFallbackStorage = true;
      const fb = readFallback();
      const migrated = migrateSplitPrograms(fb.programs, fb.settings);
      const nextSessions = migrated.changed
        ? fb.sessions.filter(
            (s) =>
              !(
                s.status === "in_progress" &&
                !s.exercises.some((ex) => ex.sets.some((st) => st.completed))
              )
          )
        : fb.sessions;
      const next = normalizeState({
        ...fb,
        programs: migrated.programs,
        sessions: nextSessions,
        settings: migrated.settings,
      });
      if (migrated.changed) writeFallback(next);
      return next;
    } finally {
      // Allow future explicit reloads (e.g., after import/reset) to re-read DB
      initPromise = null;
    }
  })();

  return initPromise;
}

export async function saveProgram(program: WorkoutProgram): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    const exists = state.programs.some((p) => p.id === program.id);
    writeFallback({
      ...state,
      programs: exists
        ? state.programs.map((p) => (p.id === program.id ? program : p))
        : [...state.programs, program],
    });
    return;
  }
  try {
    const db = await openDB();
    await putOne(db, STORES.programs, program);
  } catch {
    useFallbackStorage = true;
    await saveProgram(program);
  }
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
  try {
    const db = await openDB();
    await deleteOne(db, STORES.programs, programId);
  } catch {
    useFallbackStorage = true;
    await removeProgram(programId);
  }
}

export async function saveCycle(cycle: ProgramCycle): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    const exists = state.cycles.some((c) => c.id === cycle.id);
    writeFallback({
      ...state,
      cycles: exists
        ? state.cycles.map((c) => (c.id === cycle.id ? cycle : c))
        : [...state.cycles, cycle],
    });
    return;
  }
  try {
    const db = await openDB();
    await putOne(db, STORES.cycles, cycle);
  } catch {
    useFallbackStorage = true;
    await saveCycle(cycle);
  }
}

export async function saveSession(session: WorkoutSession): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    const exists = state.sessions.some((s) => s.id === session.id);
    writeFallback({
      ...state,
      sessions: exists
        ? state.sessions.map((s) => (s.id === session.id ? session : s))
        : [session, ...state.sessions],
    });
    return;
  }
  try {
    const db = await openDB();
    await putOne(db, STORES.sessions, session);
  } catch {
    useFallbackStorage = true;
    await saveSession(session);
  }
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
  try {
    const db = await openDB();
    await deleteOne(db, STORES.sessions, sessionId);
  } catch {
    useFallbackStorage = true;
    await removeSession(sessionId);
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  if (useFallbackStorage) {
    const state = readFallback();
    writeFallback({ ...state, settings });
    return;
  }
  try {
    const db = await openDB();
    await putOne(db, STORES.settings, settings);
  } catch {
    useFallbackStorage = true;
    await saveSettings(settings);
  }
}

export async function exportDatabase(): Promise<BackupPayload> {
  if (useFallbackStorage) {
    const state = readFallback();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      programs: state.programs,
      cycles: state.cycles,
      sessions: state.sessions,
      settings: state.settings,
    };
  }
  try {
    const db = await openDB();
    const [programs, cycles, sessions, settings] = await Promise.all([
      getAll<WorkoutProgram>(db, STORES.programs),
      getAll<ProgramCycle>(db, STORES.cycles),
      getAll<WorkoutSession>(db, STORES.sessions),
      getOne<AppSettings>(db, STORES.settings, "settings"),
    ]);
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      programs,
      cycles,
      sessions,
      settings: settings ?? null,
    };
  } catch {
    useFallbackStorage = true;
    return exportDatabase();
  }
}

export async function importDatabase(payload: BackupPayload): Promise<HydratedState> {
  initPromise = null;
  if (useFallbackStorage) {
    const next = normalizeState({
      programs: payload.programs,
      cycles: payload.cycles,
      sessions: payload.sessions,
      settings: payload.settings ?? buildDefaultState().settings,
    });
    writeFallback(next);
    return next;
  }
  try {
    const db = await openDB();
    const clearAndPut = async <T,>(storeName: StoreName, items: T[]) => {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error("Import aborted."));
        tx.onerror = () => reject(tx.error);
      });
    };

    await clearAndPut(STORES.programs, payload.programs);
    await clearAndPut(STORES.cycles, payload.cycles);
    await clearAndPut(STORES.sessions, payload.sessions);
    if (payload.settings) {
      await putOne(db, STORES.settings, payload.settings);
    }
    return loadAndSeedDatabase();
  } catch {
    useFallbackStorage = true;
    return importDatabase(payload);
  }
}
