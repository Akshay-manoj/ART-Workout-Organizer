export type Unit = "kg" | "lb";

export type TechniqueType =
  | "normal"
  | "straight"
  | "drop"
  | "superset"
  | "giant"
  | "rest-pause";

export type WeekNumber = 1 | 2 | 3 | 4;
export type BlockNumber = 1 | 2 | 3 | 4 | 5;

export interface PlanBlockSlot {
  blockNumber: BlockNumber;
  startWeek: number;
  endWeek: number;
  title: string;
  focus: string;
  programId: string;
}

export type AppTab = "workout" | "plan" | "progress" | "history" | "expenses";

export interface SetEntry {
  id: string;
  label: string;
  kind: "working" | "drop" | "rest-pause";
  round: number;
  targetReps: string;
  weight: string;
  reps: string;
  rir: string;
  restSeconds: number;
  completed: boolean;
  completedAt?: string;
}

export interface ProgramExercise {
  id: string;
  name: string;
  muscleGroup: string;
  /** Heavy barbell lift: kept at 1–2 RIR even in weeks that go to failure. */
  heavy?: boolean;
  sets: number;
  repRange: string;
  restSeconds: number;
  dropCount?: number;
  restPauseSegments?: number;
  notes?: string;
  alternatives?: string[];
}

export interface WorkoutGroup {
  id: string;
  technique: TechniqueType;
  title?: string;
  restSeconds: number;
  restPauseSeconds?: number;
  exercises: ProgramExercise[];
}

export type CardioEffort = "easy" | "moderate" | "intervals";

export interface CardioPlan {
  type: string;
  minutes: number;
  effort: CardioEffort;
  notes?: string;
}

export interface CardioLog {
  type: string;
  targetMinutes: number;
  effort: CardioEffort;
  notes?: string;
  minutes: string;
  completed: boolean;
}

export interface WorkoutDay {
  id: string;
  name: string;
  focus?: string;
  groups: WorkoutGroup[];
  /** Done after lifting. Optional: it never holds a week back. */
  cardio?: CardioPlan;
}

export interface WeekPhase {
  week: WeekNumber;
  label: string;
  rirTarget: string;
  /** Easy week: about half the sets, without drops or rest-pause bursts. */
  halfSets?: boolean;
  guidance: string;
}

export interface WorkoutProgram {
  id: string;
  name: string;
  description: string;
  durationWeeks: 4;
  createdAt: string;
  updatedAt: string;
  weekPhases: WeekPhase[];
  days: WorkoutDay[];
}

export interface ProgramCycle {
  id: string;
  programId: string;
  programName: string;
  cycleNumber: number;
  blockNumber?: BlockNumber;
  startDate: string;
  endDate?: string;
  status: "active" | "completed";
}

export interface SessionExerciseLog {
  exerciseId: string;
  name: string;
  muscleGroup: string;
  heavy?: boolean;
  technique: TechniqueType;
  groupId: string;
  groupTitle?: string;
  repRange: string;
  restSeconds: number;
  restPauseSeconds?: number;
  notes?: string;
  alternatives?: string[];
  swappedFrom?: string;
  sets: SetEntry[];
}

export interface WorkoutSession {
  id: string;
  cycleId: string;
  programId: string;
  programName: string;
  dayId: string;
  dayName: string;
  week: WeekNumber;
  easyWeek?: boolean;
  /** Unit the set weights were entered in. Stamped on load for older logs. */
  unit?: Unit;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
  status: "in_progress" | "completed";
  notes?: string;
  exercises: SessionExerciseLog[];
  cardio?: CardioLog;
}

/** Ignored once the program's own exercise is no longer `from`. */
export interface ExerciseSwap {
  from: string;
  to: string;
}

export interface ExercisePref {
  note?: string;
  bar?: { weight: number; unit: Unit };
}

export type BodyField = "weight" | "waist" | "chest" | "arms" | "thighs";

/** Body measurements for one day. */
export interface Measurement {
  id: string;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  unit: Unit;
  values: Partial<Record<BodyField, number>>;
  updatedAt: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  currency: string;
  cents: number;
  note: string;
  updatedAt: string;
}

export interface AppSettings {
  id: "settings";
  unit: Unit;
  activeCycleId: string;
  selectedWeek: WeekNumber;
  selectedDayId: string;
  soundEnabled: boolean;
  autoRestTimer: boolean;
  planSlots?: PlanBlockSlot[];
  /** Exercises permanently replaced, by program exercise id. */
  swaps?: Record<string, ExerciseSwap>;
  /** Weekdays to train on, as Date.getDay() numbers. */
  trainingDays?: number[];
  /** Notes and bar choice that stay with an exercise, by lowercase name. */
  exercisePrefs?: Record<string, ExercisePref>;
  /** Last one-off data migration applied (see MIGRATION_VERSION in db.ts). */
  migrationVersion?: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  programs: WorkoutProgram[];
  cycles: ProgramCycle[];
  sessions: WorkoutSession[];
  /** Missing from backups made before measurements existed. */
  measurements?: Measurement[];
  expenses?: Expense[];
  settings: AppSettings | null;
}

export interface TechniqueMeta {
  id: TechniqueType;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const TECHNIQUE_META: Record<TechniqueType, TechniqueMeta> = {
  normal: {
    id: "normal",
    label: "Normal Sets",
    shortLabel: "Normal",
    description: "Standard working sets with weight, reps, and rest.",
    badgeClass: "bg-[#192220] text-[#9eb0aa] border-[#2a3633]",
  },
  straight: {
    id: "straight",
    label: "Straight Sets",
    shortLabel: "Straight",
    description: "Track each working set independently with consistent load.",
    badgeClass: "bg-[#132520] text-[#4ad29d] border-[#1f4d3d]",
  },
  drop: {
    id: "drop",
    label: "Drop Sets",
    shortLabel: "Drop Set",
    description: "Perform immediate weight reductions inside one working set.",
    badgeClass: "bg-[#251f14] text-[#eab459] border-[#4d3d20]",
  },
  superset: {
    id: "superset",
    label: "Superset",
    shortLabel: "Superset",
    description: "Two exercises performed back-to-back before resting.",
    badgeClass: "bg-[#14222c] text-[#60b6ee] border-[#214155]",
  },
  giant: {
    id: "giant",
    label: "Giant Set",
    shortLabel: "Giant Set",
    description: "Three or more exercises grouped into one continuous round.",
    badgeClass: "bg-[#22192b] text-[#c08ef5] border-[#3d2952]",
  },
  "rest-pause": {
    id: "rest-pause",
    label: "Rest-Pause",
    shortLabel: "Rest-Pause",
    description: "Short 15–20s mini-rest intervals to extend one working set.",
    badgeClass: "bg-[#28191b] text-[#f0838d] border-[#52292f]",
  },
};

export const MUSCLE_GROUPS = [
  "Chest",
  "Back",
  "Shoulders",
  "Quads",
  "Hamstrings",
  "Glutes",
  "Adductors",
  "Calves",
  "Biceps",
  "Triceps",
  "Abs",
  "Full Body",
];
