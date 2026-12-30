"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Calendar,
  Wallet,
  Dumbbell,
  History as HistoryIcon,
  PlayCircle,
  Timer,
  TimerOff,
  TrendingUp,
} from "lucide-react";
import type {
  AppSettings,
  AppTab,
  BackupPayload,
  BlockNumber,
  ExercisePref,
  ExerciseSwap,
  Measurement,
  Expense,
  ProgramCycle,
  WeekNumber,
  WorkoutProgram,
  WorkoutSession,
} from "@/lib/types";
import { createDefaultPlanSlots } from "@/lib/seed";
import {
  exportDatabase,
  hasTemporaryStorage,
  subscribeStorage,
  importDatabase,
  loadAndSeedDatabase,
  removeMeasurement,
  removeExpense,
  removeProgram,
  removeSession,
  saveCycle,
  saveMeasurement,
  saveExpense,
  saveProgram,
  saveSession,
  saveSettings,
} from "@/lib/db";
import {
  convertSessionUnit,
  createSessionFromDay,
  getCycleBlockNumber,
  getCycleProgress,
  getGlobalWeek,
  playTimerChime,
  primeTimerAudio,
  triggerHaptic,
  uid,
} from "@/lib/utils";
import { getSyncStatus, startSync, subscribeSyncStatus } from "@/lib/sync";
import { downloadBackup } from "@/lib/download-backup";
import { localDate } from "@/lib/body";
import { DEFAULT_TRAINING_DAYS, finishTime } from "@/lib/schedule";
import { useWakeLock } from "@/lib/useWakeLock";
import { Expenses } from "./Expenses";
import { ScheduleCard } from "./ScheduleCard";
import { SignInGate } from "./SignInGate";
import { PwaRegister } from "./PwaRegister";
import { WorkoutView } from "./WorkoutView";
import { PlanView } from "./PlanView";
import { ProgressView } from "./ProgressView";
import { HistoryView } from "./HistoryView";
import { ProgramEditorModal } from "./ProgramEditorModal";
import { RestTimerDock } from "./RestTimerDock";

interface TimerState {
  /** Wall-clock finish time, so the countdown survives a locked or backgrounded phone. */
  endsAt: number;
  remaining: number;
  total: number;
  label: string;
  isRestPause: boolean;
  running: boolean;
}

const TABS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "workout", label: "Workout", icon: PlayCircle },
  { id: "plan", label: "20-Week Plan", icon: Calendar },
  { id: "progress", label: "Progress", icon: TrendingUp },
  { id: "expenses", label: "Expenses", icon: Wallet },
  { id: "history", label: "History", icon: HistoryIcon },
];

export function AppShell() {
  const { signedIn, rejectedCount } = useSyncExternalStore(subscribeSyncStatus, getSyncStatus, getSyncStatus);
  const temporaryStorage = useSyncExternalStore(subscribeStorage, hasTemporaryStorage, () => false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slowLoad, setSlowLoad] = useState(false);

  const [programs, setPrograms] = useState<WorkoutProgram[]>([]);
  const [cycles, setCycles] = useState<ProgramCycle[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    id: "settings",
    unit: "kg",
    activeCycleId: "",
    selectedWeek: 1,
    selectedDayId: "",
    soundEnabled: true,
    autoRestTimer: true,
  });

  const [activeTab, setActiveTab] = useState<AppTab>("workout");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [editorTarget, setEditorTarget] = useState<WorkoutProgram | null | "new">(null);
  const [toast, setToast] = useState<string | null>(null);
  const [timer, setTimer] = useState<TimerState | null>(null);

  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSavesRef = useRef(new Map<string, WorkoutSession>());
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2400);
  }, []);

  const reportSaveFailure = useCallback(() => {
    showToast("Could not save — check device storage.");
  }, [showToast]);

  const flushPendingSaves = useCallback(async () => {
    if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
    saveDebounceRef.current = null;
    const pending = [...pendingSavesRef.current.values()];
    pendingSavesRef.current.clear();
    try {
      await Promise.all(pending.map((s) => saveSession(s)));
    } catch {
      // Keep unsaved edits queued (unless newer ones arrived) for the next flush
      for (const s of pending) {
        if (!pendingSavesRef.current.has(s.id)) pendingSavesRef.current.set(s.id, s);
      }
      reportSaveFailure();
    }
  }, [reportSaveFailure]);

  const queueSessionSave = useCallback(
    (session: WorkoutSession) => {
      pendingSavesRef.current.set(session.id, session);
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = setTimeout(flushPendingSaves, 180);
    },
    [flushPendingSaves]
  );

  // Don't lose the last keystrokes when the app is closed or backgrounded
  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") void flushPendingSaves();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", flushPendingSaves);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", flushPendingSaves);
    };
  }, [flushPendingSaves]);

  // Hydrate & seed IndexedDB (with automatic localStorage fallback) once on mount
  useEffect(() => {
    let active = true;
    const slowTimer = setTimeout(() => {
      if (active) setSlowLoad(true);
    }, 2500);

    loadAndSeedDatabase()
      .then((state) => {
        if (!active) return;
        setPrograms(state.programs);
        setCycles(state.cycles);
        setSessions(state.sessions);
        setMeasurements(state.measurements);
        setExpenses(state.expenses);
        setSettings(state.settings);
        setReady(true);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not initialize local storage."
        );
      })
      .finally(() => {
        clearTimeout(slowTimer);
      });

    return () => {
      active = false;
      clearTimeout(slowTimer);
    };
  }, []);

  // Cloud sync: show changes pulled from other devices without disturbing unsaved work here
  useEffect(() => {
    if (!ready) return;
    return startSync({
      flushLocal: flushPendingSaves,
      onRemoteChange: (state) => {
        const pending = pendingSavesRef.current;
        setPrograms(state.programs);
        setCycles(state.cycles);
        setSettings(state.settings);
        setMeasurements(state.measurements);
        setExpenses(state.expenses);
        setSessions((prev) => {
          const stored = new Set(state.sessions.map((s) => s.id));
          const unsaved = prev.filter(
            (s) =>
              !stored.has(s.id) &&
              (pending.has(s.id) ||
                (s.status === "in_progress" && s.updatedAt === s.startedAt))
          );
          return [...unsaved, ...state.sessions.map((s) => pending.get(s.id) ?? s)];
        });
      },
      onAccountSwitch: (state) => {
        if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current);
        saveDebounceRef.current = null;
        pendingSavesRef.current.clear();
        setPrograms(state.programs);
        setCycles(state.cycles);
        setSettings(state.settings);
        setSessions(state.sessions);
        setMeasurements(state.measurements);
        setExpenses(state.expenses);
        setActiveSessionId(null);
        setEditorTarget(null);
        setTimer(null);
      },
    });
  }, [ready, flushPendingSaves]);

  // Countdown rest timer, derived from the wall clock
  const timerRunning = timer?.running ?? false;
  const timerEndsAt = timer?.endsAt ?? 0;
  const timerIsRestPause = timer?.isRestPause ?? false;
  useEffect(() => {
    if (!timerRunning) return;
    const tick = () => {
      const left = Math.ceil((timerEndsAt - Date.now()) / 1000);
      if (left > 0) {
        setTimer((prev) => (prev && prev.remaining !== left ? { ...prev, remaining: left } : prev));
        return;
      }
      clearInterval(id);
      setTimer(null);
      if (settings.soundEnabled) playTimerChime();
      triggerHaptic([80, 50, 120]);
      showToast(timerIsRestPause ? "Rest-pause ready — hit it!" : "Rest complete — next set!");
    };
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [timerRunning, timerEndsAt, timerIsRestPause, settings.soundEnabled, showToast]);

  const activeCycle = useMemo(() => {
    return (
      cycles.find((c) => c.id === settings.activeCycleId) ??
      cycles.find((c) => c.status === "active") ??
      cycles[0]
    );
  }, [cycles, settings.activeCycleId]);

  const activeProgram = useMemo(() => {
    if (!activeCycle) return programs[0];
    return programs.find((p) => p.id === activeCycle.programId) ?? programs[0];
  }, [programs, activeCycle]);

  const selectedDay = useMemo(() => {
    if (!activeProgram) return undefined;
    return (
      activeProgram.days.find((d) => d.id === settings.selectedDayId) ??
      activeProgram.days[0]
    );
  }, [activeProgram, settings.selectedDayId]);

  const cycleProgress = useMemo(
    () => getCycleProgress(activeCycle, activeProgram, sessions),
    [activeCycle, activeProgram, sessions]
  );

  // Resolve current session for (activeCycle, selectedWeek, selectedDay)
  const loggedSession = useMemo(() => {
    if (activeSessionId) {
      const explicit = sessions.find((s) => s.id === activeSessionId);
      if (explicit) return explicit;
    }
    if (!activeCycle || !selectedDay) return null;

    // Prefer in-progress session for this week & day
    const inProg = sessions.find(
      (s) =>
        s.cycleId === activeCycle.id &&
        s.week === settings.selectedWeek &&
        s.dayId === selectedDay.id &&
        s.status === "in_progress"
    );
    if (inProg) return inProg;

    // Otherwise most recent completed session for this week & day (viewable!)
    const completed = sessions
      .filter(
        (s) =>
          s.cycleId === activeCycle.id &&
          s.week === settings.selectedWeek &&
          s.dayId === selectedDay.id &&
          s.status === "completed"
      )
      .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt))[0];
    return completed ?? null;
  }, [activeSessionId, sessions, activeCycle, selectedDay, settings.selectedWeek]);

  // Unlogged day: show a derived draft. It is only stored once edited, so browsing days
  // doesn't fill History and program edits show up immediately.
  const draftSession = useMemo(() => {
    if (loggedSession || !activeProgram || !activeCycle || !selectedDay) return null;
    return createSessionFromDay(
      activeProgram,
      activeCycle,
      selectedDay,
      settings.selectedWeek,
      sessions,
      settings.unit,
      settings.swaps
    );
  }, [loggedSession, activeProgram, activeCycle, selectedDay, settings.selectedWeek, settings.unit, settings.swaps, sessions]);
  const activeSession = loggedSession ?? draftSession;

  useWakeLock(
    signedIn && activeTab === "workout" && loggedSession?.status === "in_progress"
      ? loggedSession.updatedAt
      : null
  );

  const persistSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next).catch(reportSaveFailure);
  }, [reportSaveFailure]);

  const handleToggleUnit = () => {
    const unit = settings.unit === "kg" ? "lb" : "kg";
    // Saved logs keep their original unit and are converted for display; open logs switch over
    const converted = new Map(
      sessions
        .filter((s) => s.status === "in_progress" && s.unit !== unit)
        .map((s) => [s.id, convertSessionUnit(s, unit)])
    );
    setSessions((prev) => prev.map((s) => converted.get(s.id) ?? s));
    converted.forEach((s) => queueSessionSave(s));
    persistSettings({ ...settings, unit });
  };

  const handleToggleRestTimer = () => {
    const autoRestTimer = !settings.autoRestTimer;
    if (!autoRestTimer) setTimer(null);
    persistSettings({ ...settings, autoRestTimer });
    showToast(autoRestTimer ? "Automatic rest timer on" : "Automatic rest timer off");
  };

  const handleRememberSwap = (exerciseId: string, swap: ExerciseSwap | null) => {
    const swaps = { ...settings.swaps };
    if (swap) swaps[exerciseId] = swap;
    else delete swaps[exerciseId];
    persistSettings({ ...settings, swaps });
  };

  const handleChangePref = (exerciseName: string, pref: ExercisePref) => {
    const exercisePrefs = { ...settings.exercisePrefs, [exerciseName.trim().toLowerCase()]: pref };
    persistSettings({ ...settings, exercisePrefs });
  };

  const handleSaveMeasurement = async (measurement: Measurement) => {
    try {
      await saveMeasurement(measurement);
    } catch {
      reportSaveFailure();
      return;
    }
    setMeasurements((prev) =>
      [...prev.filter((m) => m.id !== measurement.id), measurement].sort((a, b) =>
        a.date.localeCompare(b.date)
      )
    );
    showToast("Measurements saved");
  };

  const handleDeleteMeasurement = async (id: string) => {
    if (!window.confirm("Delete this day's measurements? This cannot be undone.")) return;
    try {
      await removeMeasurement(id);
    } catch {
      reportSaveFailure();
      return;
    }
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
  };

  const handleNewRecord = (message: string) => {
    triggerHaptic([60, 40, 60, 40, 120]);
    showToast(message);
  };

  const handleSelectWeek = (week: WeekNumber) => {
    setActiveSessionId(null);
    persistSettings({ ...settings, selectedWeek: week });
  };

  const handleOpenWorkout = (week: WeekNumber, dayId: string) => {
    setActiveSessionId(null);
    persistSettings({ ...settings, selectedWeek: week, selectedDayId: dayId });
  };

  const handleSelectDay = (dayId: string) => {
    setActiveSessionId(null);
    persistSettings({ ...settings, selectedDayId: dayId });
  };

  const handleUpdateSession = useCallback(
    (next: WorkoutSession) => {
      const isNew = !sessions.some((s) => s.id === next.id);
      // A draft's clock starts at the first edit, unless it was dated to an earlier day
      const isToday = localDate(new Date(next.startedAt)) === localDate(new Date(next.updatedAt));
      const session = isNew && isToday ? { ...next, startedAt: next.updatedAt } : next;
      setSessions((prev) =>
        prev.some((s) => s.id === session.id)
          ? prev.map((s) => (s.id === session.id ? session : s))
          : [session, ...prev]
      );
      setActiveSessionId(session.id);
      queueSessionSave(session);
    },
    [sessions, queueSessionSave]
  );

  const handleFinishSession = useCallback(() => {
    if (!activeSession) return;
    const now = new Date().toISOString();
    const completedSession: WorkoutSession = {
      ...activeSession,
      status: "completed",
      completedAt: finishTime(activeSession.startedAt, new Date(now)),
      updatedAt: now,
    };
    setSessions((prev) => prev.map((s) => (s.id === completedSession.id ? completedSession : s)));
    setActiveSessionId(completedSession.id);
    pendingSavesRef.current.delete(completedSession.id);
    saveSession(completedSession)
      .then(() => {
        triggerHaptic([60, 40, 80]);
        showToast(`${completedSession.dayName} saved to History!`);
        setTimer(null);
      })
      .catch(() => {
        queueSessionSave(completedSession);
        showToast("Save failed — retrying.");
      });
  }, [activeSession, queueSessionSave, showToast]);

  const handleStartFreshSession = useCallback(() => {
    if (!activeProgram || !activeCycle || !selectedDay) return;
    const fresh = createSessionFromDay(
      activeProgram,
      activeCycle,
      selectedDay,
      settings.selectedWeek,
      sessions,
      settings.unit,
      settings.swaps
    );
    // Persisted on first edit, like any other draft
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    showToast(`Started fresh ${selectedDay.name} log`);
  }, [activeProgram, activeCycle, selectedDay, settings.selectedWeek, settings.unit, settings.swaps, sessions, showToast]);

  const handleTriggerRest = useCallback(
    (seconds: number, label: string, isRestPause: boolean) => {
      if (!settings.autoRestTimer || seconds <= 0) return;
      primeTimerAudio();
      setTimer({
        endsAt: Date.now() + seconds * 1000,
        remaining: seconds,
        total: seconds,
        label,
        isRestPause,
        running: true,
      });
    },
    [settings.autoRestTimer]
  );

  // Program CRUD
  const handleSaveProgram = async (program: WorkoutProgram) => {
    try {
      await saveProgram(program);
    } catch {
      reportSaveFailure();
      return;
    }
    setPrograms((prev) => {
      const exists = prev.some((p) => p.id === program.id);
      if (exists) return prev.map((p) => (p.id === program.id ? program : p));
      return [...prev, program];
    });
    // Ensure selected day remains valid if active program edited
    if (activeCycle?.programId === program.id) {
      const validDay = program.days.some((d) => d.id === settings.selectedDayId)
        ? settings.selectedDayId
        : program.days[0]?.id ?? "";
      if (validDay !== settings.selectedDayId) {
        persistSettings({ ...settings, selectedDayId: validDay });
      }
    }
    setEditorTarget(null);
    showToast(`Saved "${program.name}"`);
  };

  const handleDuplicateProgram = async (source: WorkoutProgram) => {
    const now = new Date().toISOString();
    const copy: WorkoutProgram = {
      ...structuredClone(source),
      id: uid("prog"),
      name: `${source.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await saveProgram(copy);
    } catch {
      reportSaveFailure();
      return;
    }
    setPrograms((prev) => [...prev, copy]);
    showToast(`Duplicated "${source.name}"`);
  };

  const handleDeleteProgram = async (programId: string) => {
    const target = programs.find((p) => p.id === programId);
    if (!target || programId === activeCycle?.programId || programs.length <= 1) return;
    if (!window.confirm(`Delete "${target.name}"? Logged workouts are kept.`)) return;
    try {
      await removeProgram(programId);
    } catch {
      reportSaveFailure();
      return;
    }
    const remaining = programs.filter((p) => p.id !== programId);
    setPrograms(remaining);
    // Point plan blocks that used it at a program that still exists
    if (planSlots.some((slot) => slot.programId === programId)) {
      const defaults = createDefaultPlanSlots();
      persistSettings({
        ...settings,
        planSlots: planSlots.map((slot) => {
          if (slot.programId !== programId) return slot;
          const seedId = defaults.find((d) => d.blockNumber === slot.blockNumber)?.programId;
          const replacement = remaining.find((p) => p.id === seedId) ?? remaining[0];
          return { ...slot, programId: replacement.id };
        }),
      });
    }
    showToast("Program deleted");
  };

  const planSlots =
    settings.planSlots?.length === 5 ? settings.planSlots : createDefaultPlanSlots();

  const handleUpdateSlotProgram = (blockNumber: BlockNumber, programId: string) => {
    const nextSlots = planSlots.map((slot) =>
      slot.blockNumber === blockNumber ? { ...slot, programId } : slot
    );
    persistSettings({ ...settings, planSlots: nextSlots });
    showToast(`Updated Block ${blockNumber} program`);
  };

  // Mandatory 4-week block completion & program switch inside the 20-week plan
  const handleSwitchProgramCycle = async (
    nextProgramId: string,
    nextBlockNumber: BlockNumber
  ) => {
    if (!activeCycle) return;
    const nextProgram = programs.find((p) => p.id === nextProgramId);
    if (!nextProgram) return;

    const now = new Date().toISOString();
    const closedCycle: ProgramCycle = {
      ...activeCycle,
      status: "completed",
      endDate: now,
    };
    const nextCycle: ProgramCycle = {
      id: uid("cycle"),
      programId: nextProgram.id,
      programName: nextProgram.name,
      cycleNumber: activeCycle.cycleNumber + 1,
      blockNumber: nextBlockNumber,
      startDate: now,
      status: "active",
    };

    const nextSlots = planSlots.map((slot) =>
      slot.blockNumber === nextBlockNumber
        ? { ...slot, programId: nextProgram.id }
        : slot
    );

    try {
      await saveCycle(closedCycle);
      await saveCycle(nextCycle);
    } catch {
      reportSaveFailure();
      return;
    }

    setCycles((prev) => [
      nextCycle,
      ...prev.map((c) => (c.id === closedCycle.id ? closedCycle : c)),
    ]);
    setActiveSessionId(null);
    persistSettings({
      ...settings,
      activeCycleId: nextCycle.id,
      selectedWeek: 1,
      selectedDayId: nextProgram.days[0]?.id ?? "",
      planSlots: nextSlots,
    });
    setActiveTab("workout");
    showToast(
      `Block ${nextBlockNumber} (W${(nextBlockNumber - 1) * 4 + 1}–${nextBlockNumber * 4}): ${nextProgram.name}`
    );
  };

  const handleResumeSession = (session: WorkoutSession) => {
    setActiveSessionId(session.id);
    setActiveTab("workout");
    // Week/day selection belongs to the active block; logs from past blocks just open
    if (session.cycleId !== activeCycle?.id) return;
    persistSettings({
      ...settings,
      selectedWeek: session.week,
      selectedDayId: session.dayId,
    });
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!window.confirm("Delete this workout log? This cannot be undone.")) return;
    // Drop queued edits first so a late save can't bring the log back
    pendingSavesRef.current.delete(sessionId);
    try {
      await removeSession(sessionId);
    } catch {
      reportSaveFailure();
      return;
    }
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    if (activeSessionId === sessionId) setActiveSessionId(null);
    showToast("Session deleted");
  };

  const handleImportBackup = async (payload: BackupPayload) => {
    await flushPendingSaves();
    const hydrated = await importDatabase(payload);
    pendingSavesRef.current.clear();
    setPrograms(hydrated.programs);
    setCycles(hydrated.cycles);
    setSessions(hydrated.sessions);
    setMeasurements(hydrated.measurements);
    setExpenses(hydrated.expenses);
    setSettings(hydrated.settings);
    setActiveSessionId(null);
    showToast("Data restored from backup");
  };

  const handleExportBackup = async () => {
    await flushPendingSaves();
    return exportDatabase();
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050707] p-6 text-center">
        <div className="max-w-sm rounded-2xl border border-[#52292f] bg-[#181011] p-5">
          <h1 className="text-base font-bold text-[#f5b4ba]">Storage Unavailable</h1>
          <p className="mt-2 text-xs text-[#c7999e]">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!ready || !activeProgram || !activeCycle || !selectedDay) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050707] p-6">
        <div className="flex max-w-xs flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#1f5c45] bg-[#102920] text-[#1ed08b] animate-pulse">
            <Dumbbell className="h-6 w-6" />
          </div>
          <p className="text-xs font-medium text-[#7c8c86]">Loading local gym log...</p>
          {slowLoad && (
            <button
              type="button"
              onClick={() => {
                if ("caches" in window) {
                  caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
                }
                if ("serviceWorker" in navigator) {
                  navigator.serviceWorker
                    .getRegistrations()
                    .then((regs) => regs.forEach((r) => r.unregister()));
                }
                window.location.reload();
              }}
              className="mt-1 rounded-xl border border-[#245946] bg-[#10271e] px-3.5 py-2 text-xs font-semibold text-[#4ad29d] hover:bg-[#143327]"
            >
              Clear Cache & Reload
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!signedIn) return <SignInGate />;

  const currentPhase =
    activeProgram.weekPhases.find((p) => p.week === settings.selectedWeek) ??
    activeProgram.weekPhases[0];
  const activeBlockNumber = getCycleBlockNumber(activeCycle);
  const globalWeek = getGlobalWeek(activeBlockNumber, settings.selectedWeek);

  return (
    <div className="min-h-screen bg-[#050707] text-[#f2f6f5]">
      <main
        className={`mx-auto max-w-lg px-3 pt-[calc(env(safe-area-inset-top)+1rem)] ${
          timer
            ? "pb-[calc(env(safe-area-inset-bottom)+7rem)]"
            : "pb-[calc(env(safe-area-inset-bottom)+2.5rem)]"
        }`}
      >
        <PwaRegister />
        {(temporaryStorage || rejectedCount > 0) && (
          <div role="alert" className="mb-3 rounded-xl border border-[#4d3d20] p-3 text-sm text-[#eab459]">
            {temporaryStorage && <p>Device storage is unavailable. Export a backup before closing this app.</p>}
            {rejectedCount > 0 && <p>{rejectedCount} workout data item(s) could not sync and remain on this device.</p>}
            <button
              type="button"
              className="mt-2 underline"
              onClick={() => void handleExportBackup().then(downloadBackup).catch(() => showToast("Backup export failed."))}
            >
              Export backup
            </button>
          </div>
        )}

        {/* App Frame Header — matches UI reference screenshot */}
        <header className="rounded-2xl border border-[#202927] bg-[#0c1110]">
          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#1d5440] bg-[#102a20] text-[#1ed08b]">
                <Dumbbell className="h-5 w-5 -rotate-45" />
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-[17px] font-bold tracking-tight text-[#f2f6f5]">
                  {activeProgram.name}
                </h1>
                <p className="truncate text-xs text-[#8c9a95]">
                  Week {globalWeek}/20 · Block {activeBlockNumber} · {currentPhase.rirTarget}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleToggleRestTimer}
              aria-label="Automatic rest timer"
              aria-pressed={settings.autoRestTimer}
              className={`shrink-0 rounded-xl border border-[#283430] bg-[#151c1a] p-1.5 transition active:scale-95 ${
                settings.autoRestTimer ? "text-[#4ad29d]" : "text-[#6f7e78]"
              }`}
            >
              {settings.autoRestTimer ? (
                <Timer className="h-4.5 w-4.5" />
              ) : (
                <TimerOff className="h-4.5 w-4.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleUnit}
              aria-label="Toggle weight unit"
              className="shrink-0 rounded-xl border border-[#283430] bg-[#151c1a] px-3 py-1.5 text-xs font-bold text-[#dbe6e2] transition hover:border-[#18b77a] hover:text-[#4ad29d] active:scale-95"
            >
              {settings.unit}
            </button>
          </div>

          {/* Horizontal Underline Tab Navigation */}
          <nav
            aria-label="Primary navigation"
            className="no-scrollbar flex items-center justify-between overflow-x-auto border-t border-[#1c2422] px-1.5"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex flex-1 flex-col items-center gap-1 px-0.5 py-3 text-[10px] font-semibold transition sm:gap-1.5 sm:px-3 sm:text-xs ${
                    isActive
                      ? "text-[#4ad29d]"
                      : "text-[#8c9a95] hover:text-[#dce8e3]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  {isActive && (
                    <span className="absolute inset-x-1.5 bottom-0 h-[2.5px] rounded-full bg-[#18b77a]" />
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Main Content */}
        <div className="mt-4">
          {activeTab === "workout" && activeSession && (
            <div className="space-y-4">
            <ScheduleCard
              program={activeProgram}
              cycle={activeCycle}
              sessions={sessions}
              trainingDays={settings.trainingDays ?? DEFAULT_TRAINING_DAYS}
              openWeek={activeSession.week}
              openDayId={activeSession.cycleId === activeCycle.id ? activeSession.dayId : ""}
              onOpenWorkout={handleOpenWorkout}
              onChangeTrainingDays={(trainingDays) => persistSettings({ ...settings, trainingDays })}
              onOpenPlan={() => setActiveTab("plan")}
            />
            <WorkoutView
              program={activeProgram}
              cycle={activeCycle}
              selectedWeek={settings.selectedWeek}
              selectedDay={selectedDay}
              activeSession={activeSession}
              allSessions={sessions}
              unit={settings.unit}
              completedWeeks={cycleProgress.completedWeeks}
              onSelectWeek={handleSelectWeek}
              onSelectDay={handleSelectDay}
              onUpdateSession={handleUpdateSession}
              onFinishSession={handleFinishSession}
              onStartFreshSession={handleStartFreshSession}
              onTriggerRest={handleTriggerRest}
              onRememberSwap={handleRememberSwap}
              onNewRecord={handleNewRecord}
              exercisePrefs={settings.exercisePrefs ?? {}}
              onChangePref={handleChangePref}
            />
            </div>
          )}

          {activeTab === "plan" && (
            <PlanView
              programs={programs}
              planSlots={planSlots}
              activeCycle={activeCycle}
              cycles={cycles}
              sessions={sessions}
              onCreateProgram={() => setEditorTarget("new")}
              onEditProgram={(program) => setEditorTarget(program)}
              onDuplicateProgram={handleDuplicateProgram}
              onDeleteProgram={handleDeleteProgram}
              onUpdateSlotProgram={handleUpdateSlotProgram}
              onSwitchProgramCycle={handleSwitchProgramCycle}
            />
          )}

          {activeTab === "progress" && (
            <ProgressView
              sessions={sessions}
              cycles={cycles}
              activeCycle={activeCycle}
              program={activeProgram}
              programs={programs}
              measurements={measurements}
              onSaveMeasurement={handleSaveMeasurement}
              onDeleteMeasurement={handleDeleteMeasurement}
              currentWeek={settings.selectedWeek}
              unit={settings.unit}
            />
          )}

          {activeTab === "expenses" && (
            <Expenses
              entries={expenses}
              onSave={async (entry) => {
                await saveExpense(entry);
                setExpenses((items) => [...items.filter((item) => item.id !== entry.id), entry]);
                showToast("Expense saved");
              }}
              onDelete={async (id) => {
                await removeExpense(id);
                setExpenses((items) => items.filter((item) => item.id !== id));
              }}
            />
          )}
          {activeTab === "history" && (
            <HistoryView
              sessions={sessions}
              cycles={cycles}
              unit={settings.unit}
              onResumeSession={handleResumeSession}
              onDeleteSession={handleDeleteSession}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}
        </div>
      </main>

      {/* Floating Rest Timer Dock */}
      {timer && (
        <RestTimerDock
          remaining={timer.remaining}
          total={timer.total}
          label={timer.label}
          isRestPause={timer.isRestPause}
          running={timer.running}
          soundEnabled={settings.soundEnabled}
          onToggleRunning={() =>
            setTimer((prev) =>
              prev
                ? {
                    ...prev,
                    running: !prev.running,
                    endsAt: Date.now() + prev.remaining * 1000,
                  }
                : null
            )
          }
          onAdjust={(delta) =>
            setTimer((prev) => {
              if (!prev) return null;
              const nextRem = Math.max(Math.min(5, prev.remaining), prev.remaining + delta);
              return {
                ...prev,
                endsAt: Date.now() + nextRem * 1000,
                remaining: nextRem,
                total: Math.max(prev.total, nextRem),
              };
            })
          }
          onSkip={() => setTimer(null)}
          onToggleSound={() =>
            persistSettings({ ...settings, soundEnabled: !settings.soundEnabled })
          }
        />
      )}

      {/* Program Editor Modal */}
      {editorTarget !== null && (
        <ProgramEditorModal
          initialProgram={editorTarget === "new" ? null : editorTarget}
          onSave={handleSaveProgram}
          onClose={() => setEditorTarget(null)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed left-1/2 z-50 -translate-x-1/2 rounded-full border border-[#245946] bg-[#10271e]/95 px-4 py-2 text-xs font-semibold text-[#6ee7b7] shadow-xl backdrop-blur ${
            timer
              ? "bottom-[calc(env(safe-area-inset-bottom)+6rem)]"
              : "bottom-[calc(env(safe-area-inset-bottom)+1.25rem)]"
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
