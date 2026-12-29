import type {
  CardioPlan,
  PlanBlockSlot,
  ProgramCycle,
  WeekPhase,
  WorkoutProgram,
} from "./types";

export const DEFAULT_WEEK_PHASES: WeekPhase[] = [
  {
    week: 1,
    label: "Intro / Calibration",
    rirTarget: "2–3 RIR",
    guidance:
      "Find crisp, controlled working weights near the bottom of each rep range. Leave 2–3 clean reps in the tank.",
  },
  {
    week: 2,
    label: "Volume Build",
    rirTarget: "1–2 RIR",
    guidance:
      "Add 1–2 reps per set or a small load bump while keeping form locked in and rest intervals honest.",
  },
  {
    week: 3,
    label: "Intensification",
    rirTarget: "0–1 RIR",
    guidance:
      "Push working sets close to failure. Attack drop sets, supersets, and rest-pause bursts with controlled tempo.",
  },
  {
    week: 4,
    label: "Peak / Switch Week",
    rirTarget: "0 RIR",
    guidance:
      "Beat your previous bests, keeping 1–2 reps in reserve on heavy barbell lifts. Completing week 4 of this block unlocks your next 4-week program switch.",
  },
];

const ACCUMULATION_PHASES: WeekPhase[] = [
  {
    week: 1,
    label: "Accumulation Start",
    rirTarget: "2 RIR",
    guidance: "Set crisp baseline loads on the new block movements with strict tempo and full stretch.",
  },
  {
    week: 2,
    label: "Density Climb",
    rirTarget: "1–2 RIR",
    guidance: "Beat last week's rep totals on antagonist supersets and giant sets.",
  },
  {
    week: 3,
    label: "High Volume Push",
    rirTarget: "0–1 RIR",
    guidance: "Drive near-failure sets across isolations and push short rest-pause intervals.",
  },
  {
    week: 4,
    label: "Block Peak",
    rirTarget: "0 RIR",
    guidance: "Final week before switching to Block 3. Take isolations to the limit but keep 1–2 reps in reserve on heavy barbell lifts.",
  },
];

const STRENGTH_PHASES: WeekPhase[] = [
  {
    week: 1,
    label: "Easy Week / Strength Groove",
    rirTarget: "2 RIR",
    halfSets: true,
    guidance: "Recover from Block 2: about half the sets, no drops or rest-pause. Prioritize bar speed and bracing on heavy bench, squat, and deadlift straight sets.",
  },
  {
    week: 2,
    label: "Load Progression",
    rirTarget: "1–2 RIR",
    guidance: "Add 2.5–5 units to primary compounds while locking down back-off hypertrophy work.",
  },
  {
    week: 3,
    label: "Heavy Overreach",
    rirTarget: "0–1 RIR",
    guidance: "Top sets should feel heavy and crisp. Use drop sets and rest-pause only as finishers.",
  },
  {
    week: 4,
    label: "PR / Switch Week",
    rirTarget: "0 RIR",
    guidance: "Hit clean rep or load PRs on core lifts with 1–2 reps still in reserve before rotating into the Golden Era density block.",
  },
];

const DENSITY_PHASES: WeekPhase[] = [
  {
    week: 1,
    label: "Density Intro",
    rirTarget: "2 RIR",
    guidance: "Adapt to higher isolation density, shorter rests, and classic body-part pump work.",
  },
  {
    week: 2,
    label: "Pump & Stretch",
    rirTarget: "1 RIR",
    guidance: "Slow eccentrics and hard peak contractions on every superset and tri-set.",
  },
  {
    week: 3,
    label: "Metabolic Overreach",
    rirTarget: "0–1 RIR",
    guidance: "Keep transitions tight on giant sets and drive drop sets past the burn.",
  },
  {
    week: 4,
    label: "Block 4 Peak",
    rirTarget: "0 RIR",
    guidance: "Max pump week before the final 4-week Peak Intensification block.",
  },
];

const PEAK_PHASES: WeekPhase[] = [
  {
    week: 1,
    label: "Easy Week / Peak Opener",
    rirTarget: "1–2 RIR",
    halfSets: true,
    guidance: "Recover from Block 4: about half the sets, no drops or rest-pause. Re-anchor heavy compounds from Block 1 and compare directly against your Week 1 numbers.",
  },
  {
    week: 2,
    label: "Intensity Escalation",
    rirTarget: "1 RIR",
    guidance: "Push every primary set heavier than Block 1 while owning drop sets and rest-pause reps.",
  },
  {
    week: 3,
    label: "All-Out Push",
    rirTarget: "0 RIR",
    guidance: "True bodybuilding intensification across the full split. Chase lifetime rep PRs, keeping 1–2 reps in reserve on heavy barbell lifts.",
  },
  {
    week: 4,
    label: "Week 20 Finale",
    rirTarget: "0 RIR",
    guidance: "Final week of the 20-week plan! Beat your Block 1 baseline across every single lift.",
  },
];

const walk = (minutes: number): CardioPlan => ({ type: "Incline Walk", minutes, effort: "easy" });
const legDayBike: CardioPlan = {
  type: "Stationary Bike",
  minutes: 10,
  effort: "easy",
  notes: "Light spin only. Your legs have done their work today.",
};
const deadliftDayWalk: CardioPlan = {
  type: "Outdoor Walk",
  minutes: 10,
  effort: "easy",
  notes: "Flat and relaxed, to loosen up after deadlifts.",
};
const bikeIntervals: CardioPlan = {
  type: "Stationary Bike",
  minutes: 15,
  effort: "intervals",
  notes: "4 min easy, then 7 rounds of 20 s hard and 70 s easy, then ease off to finish.",
};

/**
 * Cardio by training day. Kept low-impact and short so it doesn't cut into muscle gain:
 * intervals once a week at most, and never on a leg day or the day before one.
 */
const DAY_CARDIO: Record<string, CardioPlan> = {
  // Blocks 1 and 5
  day_push: bikeIntervals,
  day_pull: walk(20),
  day_quads: legDayBike,
  day_upper: walk(20),
  day_hams_glutes: deadliftDayWalk,
  // Block 2
  vs_chest_tri: bikeIntervals,
  vs_back_bi: walk(20),
  vs_quads: legDayBike,
  vs_shoulders_arms: walk(20),
  vs_hams_glutes: deadliftDayWalk,
  // Block 3: every upper day is followed by legs, so no intervals
  ht_upper_a: walk(25),
  ht_quads: legDayBike,
  ht_upper_b: walk(25),
  ht_hams_glutes: deadliftDayWalk,
  // Block 4
  ge_chest: bikeIntervals,
  ge_back: walk(20),
  ge_shoulders: { type: "Elliptical", minutes: 20, effort: "easy" },
  ge_quads: legDayBike,
  ge_arms: walk(20),
  ge_hams_glutes: deadliftDayWalk,
};

export function createSeedPrograms(): WorkoutProgram[] {
  const now = new Date().toISOString();

  // BLOCK 1 (Weeks 1–4): PPLUL Foundation
  const pplul: WorkoutProgram = {
    id: "prog_pplul_4wk",
    name: "PPLUL Foundation",
    description:
      "Block 1 (Weeks 1–4): Build a strong base with separate Quads & Calves and Hams, Glutes & Adductors days anchored by Barbell Deadlift.",
    durationWeeks: 4,
    createdAt: now,
    updatedAt: now,
    weekPhases: DEFAULT_WEEK_PHASES,
    days: [
      {
        id: "day_push",
        name: "Push",
        focus: "Chest, Front/Side Delts, Triceps",
        groups: [
          {
            id: "grp_push_bench",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "ex_bb_bench",
                name: "Barbell Bench Press",
                heavy: true,
                muscleGroup: "Chest",
                sets: 3,
                repRange: "5–8",
                restSeconds: 150,
                notes: "Keep shoulder blades pinned. Same working weight across all 3 straight sets.",
                alternatives: [
                  "Dumbbell Bench Press",
                  "Converging Chest Press",
                  "Smith Machine Bench Press",
                ],
              },
            ],
          },
          {
            id: "grp_push_inc_db",
            technique: "normal",
            restSeconds: 105,
            exercises: [
              {
                id: "ex_inc_db",
                name: "Incline Dumbbell Press",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "8–12",
                restSeconds: 105,
                notes: "30° bench angle, deep stretch at bottom.",
                alternatives: ["Incline Barbell Press", "Incline Machine Press"],
              },
            ],
          },
          {
            id: "grp_push_ss",
            technique: "superset",
            title: "Upper Chest & Lateral Delt Pair",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_cable_fly",
                name: "Cable Chest Fly",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
                notes: "Squeeze hard at midline for 1s.",
                alternatives: ["Pec Deck Fly", "Dumbbell Fly"],
              },
              {
                id: "ex_lat_raise",
                name: "Dumbbell Lateral Raise",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
                notes: "Move straight from flies without resting.",
                alternatives: ["Cable Lateral Raise", "Machine Lateral Raise"],
              },
            ],
          },
          {
            id: "grp_push_drop",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_rope_pushdown",
                name: "Rope Triceps Pushdown",
                muscleGroup: "Triceps",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                dropCount: 2,
                notes: "On final set drop weight ~20% twice with zero rest.",
                alternatives: ["Straight Bar Pushdown", "Cable Overhead Extension"],
              },
            ],
          },
          {
            id: "grp_push_rp",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ex_mach_ohp",
                name: "Machine Shoulder Press",
                muscleGroup: "Shoulders",
                sets: 1,
                repRange: "8–10",
                restSeconds: 90,
                restPauseSegments: 2,
                notes: "Hit failure, breathe 15s, crank out RP1 & RP2 with same load.",
                alternatives: ["Seated Dumbbell Press", "Smith Overhead Press"],
              },
            ],
          },
        ],
      },
      {
        id: "day_pull",
        name: "Pull",
        focus: "Lats, Upper Back, Rear Delts, Biceps",
        groups: [
          {
            id: "grp_pull_pu",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "ex_pullup",
                name: "Weighted Pull-Up",
                muscleGroup: "Back",
                sets: 3,
                repRange: "6–8",
                restSeconds: 150,
                notes: "Full dead hang stretch each rep. Use 0 if bodyweight.",
                alternatives: ["Lat Pulldown", "Neutral-Grip Pulldown"],
              },
            ],
          },
          {
            id: "grp_pull_row",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ex_bb_row",
                name: "Barbell Bent-Over Row",
                heavy: true,
                muscleGroup: "Back",
                sets: 3,
                repRange: "8–10",
                restSeconds: 120,
                notes: "Pull to lower sternum, pause briefly at top.",
                alternatives: ["T-Bar Row", "Pendlay Row", "Chest-Supported Row"],
              },
            ],
          },
          {
            id: "grp_pull_drop",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_cable_row",
                name: "Seated Cable Row",
                muscleGroup: "Back",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                dropCount: 2,
                notes: "Two quick pin drops on the final working set.",
                alternatives: ["Machine High Row", "Single-Arm Dumbbell Row"],
              },
            ],
          },
          {
            id: "grp_pull_ss",
            technique: "superset",
            title: "Rear Delt & Brachialis Superset",
            restSeconds: 75,
            exercises: [
              {
                id: "ex_face_pull",
                name: "Cable Face Pull",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "15–20",
                restSeconds: 75,
                notes: "External rotate at peak contraction.",
                alternatives: ["Reverse Pec Deck", "Bent-Over Rear Delt Raise"],
              },
              {
                id: "ex_hammer_curl",
                name: "Dumbbell Hammer Curl",
                muscleGroup: "Biceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
                notes: "Strict elbow position, no swing.",
                alternatives: ["Rope Cable Hammer Curl", "Cross-Body Hammer Curl"],
              },
            ],
          },
          {
            id: "grp_pull_rp",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ex_ez_curl",
                name: "EZ-Bar Curl",
                muscleGroup: "Biceps",
                sets: 1,
                repRange: "8–12",
                restSeconds: 90,
                restPauseSegments: 2,
                notes: "Classic Doggcrapp-style rest-pause finisher.",
                alternatives: ["Barbell Curl", "Preacher Curl Machine"],
              },
            ],
          },
        ],
      },
      {
        id: "day_quads",
        name: "Quads",
        focus: "Quad & Calf Dominant",
        groups: [
          {
            id: "grp_quads_squat",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "ex_back_squat",
                name: "Barbell Back Squat",
                heavy: true,
                muscleGroup: "Quads",
                sets: 3,
                repRange: "6–8",
                restSeconds: 180,
                notes: "Heels slightly elevated or narrow stance for maximum quad stretch.",
                alternatives: ["Hack Squat", "Front Squat", "Pendulum Squat"],
              },
            ],
          },
          {
            id: "grp_quads_hack",
            technique: "normal",
            restSeconds: 150,
            exercises: [
              {
                id: "ex_hack_squat",
                name: "Hack Squat",
                muscleGroup: "Quads",
                sets: 3,
                repRange: "8–12",
                restSeconds: 150,
                notes: "Deep knee flexion, slow 3-second eccentric, knees forward.",
                alternatives: ["Leg Press (Low Foot)", "Smith Machine Squat", "Bulgarian Split Squat"],
              },
            ],
          },
          {
            id: "grp_quads_ext_drop",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_leg_ext",
                name: "Leg Extension",
                muscleGroup: "Quads",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                dropCount: 2,
                notes: "1s peak squeeze. Drop ~20% twice on final working set.",
                alternatives: ["Sissy Squat", "Spanish Squat"],
              },
            ],
          },
          {
            id: "grp_quads_calves_ss",
            technique: "superset",
            title: "Gastroc & Soleus Calf Superset",
            restSeconds: 75,
            exercises: [
              {
                id: "ex_standing_calf",
                name: "Standing Calf Raise",
                muscleGroup: "Calves",
                sets: 3,
                repRange: "10–15",
                restSeconds: 75,
                notes: "2-second pause in deep bottom stretch, full rise onto big toe.",
                alternatives: ["Leg Press Calf Raise", "Donkey Calf Raise"],
              },
              {
                id: "ex_seated_calf",
                name: "Seated Calf Raise",
                muscleGroup: "Calves",
                sets: 3,
                repRange: "15–20",
                restSeconds: 75,
                notes: "Move straight from standing raises to torch the soleus.",
                alternatives: ["Single-Leg Seated Calf Raise", "Bent-Knee Calf Raise"],
              },
            ],
          },
          {
            id: "grp_quads_lp_rp",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 20,
            exercises: [
              {
                id: "ex_leg_press_quad",
                name: "Leg Press (Narrow/Low)",
                muscleGroup: "Quads",
                sets: 1,
                repRange: "12–15",
                restSeconds: 90,
                restPauseSegments: 2,
                notes: "Quad pump finisher: hit failure, breathe 20s, repeat for RP1 & RP2.",
                alternatives: ["Goblet Squat", "Walking Lunge"],
              },
            ],
          },
        ],
      },
      {
        id: "day_upper",
        name: "Upper",
        focus: "Upper Torso Volume & Pump",
        groups: [
          {
            id: "grp_up_press",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ex_inc_bb",
                name: "Incline Barbell Press",
                heavy: true,
                muscleGroup: "Chest",
                sets: 3,
                repRange: "6–10",
                restSeconds: 120,
                alternatives: ["Flat Dumbbell Press", "Incline Machine Press"],
              },
            ],
          },
          {
            id: "grp_up_row",
            technique: "normal",
            restSeconds: 105,
            exercises: [
              {
                id: "ex_cs_row",
                name: "Chest-Supported Row",
                muscleGroup: "Back",
                sets: 3,
                repRange: "8–12",
                restSeconds: 105,
                alternatives: ["Seated Cable Row", "Machine Row"],
              },
            ],
          },
          {
            id: "grp_up_giant",
            technique: "giant",
            title: "3D Shoulder Giant Set",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_arnold",
                name: "Arnold Press",
                muscleGroup: "Shoulders",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                alternatives: ["Dumbbell Shoulder Press", "Machine Press"],
              },
              {
                id: "ex_cable_lat",
                name: "Cable Lateral Raise",
                muscleGroup: "Shoulders",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                alternatives: ["Dumbbell Lateral Raise", "Machine Lateral Raise"],
              },
              {
                id: "ex_rear_fly",
                name: "Rear Delt Fly",
                muscleGroup: "Shoulders",
                sets: 2,
                repRange: "15–20",
                restSeconds: 90,
                alternatives: ["Face Pull", "Reverse Cable Fly"],
              },
            ],
          },
          {
            id: "grp_up_arms",
            technique: "superset",
            title: "Antagonist Arm Superset",
            restSeconds: 75,
            exercises: [
              {
                id: "ex_oh_tri",
                name: "Overhead Triceps Extension",
                muscleGroup: "Triceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
                alternatives: ["Skullcrusher", "JM Press"],
              },
              {
                id: "ex_inc_curl",
                name: "Incline Dumbbell Curl",
                muscleGroup: "Biceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
                alternatives: ["Bayesian Cable Curl", "Alternating DB Curl"],
              },
            ],
          },
        ],
      },
      {
        id: "day_hams_glutes",
        name: "Hams & Glutes",
        focus: "Deadlift, Hamstrings, Glutes & Adductors",
        groups: [
          {
            id: "grp_hg_deadlift",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "ex_deadlift",
                name: "Barbell Deadlift",
                heavy: true,
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "5–6",
                restSeconds: 180,
                notes: "Full reset each rep, brace hard, keep bar close to shins.",
                alternatives: ["Trap Bar Deadlift", "Sumo Deadlift", "Romanian Deadlift"],
              },
            ],
          },
          {
            id: "grp_hg_hip_thrust",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ex_hip_thrust",
                name: "Barbell Hip Thrust",
                muscleGroup: "Glutes",
                sets: 3,
                repRange: "8–12",
                restSeconds: 120,
                notes: "Posterior pelvic tilt and hard 1-second glute lockout at the top.",
                alternatives: ["Glute Drive Machine", "Bulgarian Split Squat", "Kas Glute Bridge"],
              },
            ],
          },
          {
            id: "grp_hg_curl_drop",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ex_seated_curl",
                name: "Seated Leg Curl",
                muscleGroup: "Hamstrings",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                dropCount: 2,
                notes: "Lean slightly forward over hips for more hamstring stretch. Two drops on final set.",
                alternatives: ["Single-Leg Seated Curl", "Nordic Curl", "Cable Hamstring Curl"],
              },
            ],
          },
          {
            id: "grp_hg_giant",
            technique: "giant",
            title: "Posterior Chain & Adductor Giant Set",
            restSeconds: 120,
            exercises: [
              {
                id: "ex_adductor",
                name: "Hip Adductor Machine",
                muscleGroup: "Adductors",
                sets: 2,
                repRange: "12–15",
                restSeconds: 120,
                notes: "Controlled stretch out, hard squeeze inward.",
                alternatives: ["Copenhagen Plank", "Wide-Stance Leg Press", "Sumo Squat"],
              },
              {
                id: "ex_db_rdl",
                name: "Dumbbell Romanian Deadlift",
                muscleGroup: "Hamstrings",
                sets: 2,
                repRange: "10–12",
                restSeconds: 120,
                notes: "Soft knees, hinge hips back for deep hamstring tension.",
                alternatives: ["45° Back Extension", "Nordic Curl", "Single-Leg DB RDL"],
              },
              {
                id: "ex_pull_through",
                name: "Cable Pull-Through",
                muscleGroup: "Glutes",
                sets: 2,
                repRange: "12–15",
                restSeconds: 120,
                notes: "Snap hips through and squeeze glutes hard.",
                alternatives: ["45° Back Extension", "Sumo Dumbbell Deadlift"],
              },
            ],
          },
          {
            id: "grp_hg_add_rp",
            technique: "rest-pause",
            restSeconds: 75,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ex_adductor_rp",
                name: "Sumo Goblet Squat",
                muscleGroup: "Adductors",
                sets: 1,
                repRange: "12–15",
                restSeconds: 75,
                restPauseSegments: 2,
                notes: "Wide stance, toes out to crush inner thighs & glutes. 15s mini-rests.",
                alternatives: ["Adductor Machine", "Cable Hip Adduction"],
              },
            ],
          },
          {
            id: "grp_hg_abs",
            technique: "superset",
            title: "Core Finisher",
            restSeconds: 60,
            exercises: [
              {
                id: "ex_cable_crunch",
                name: "Cable Crunch",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–15",
                restSeconds: 60,
                alternatives: ["Ab Wheel Rollout", "Weighted Crunch"],
              },
              {
                id: "ex_hanging_knee",
                name: "Hanging Knee Raise",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–20",
                restSeconds: 60,
                alternatives: ["Captain's Chair Raise", "Reverse Crunch"],
              },
            ],
          },
        ],
      },
    ],
  };

  // BLOCK 2 (Weeks 5–8): Volume Split (Chest & Back strictly separated for recovery)
  const volumeSplit: WorkoutProgram = {
    id: "prog_volume_split_4wk",
    name: "Volume 5-Day Split",
    description:
      "Block 2 (Weeks 5–8): High-volume hypertrophy with Chest & Tri and Back & Bi on separate days, a second lighter chest and back session, plus dedicated Quads/Calves and Hams/Glutes/Adductors days.",
    durationWeeks: 4,
    createdAt: now,
    updatedAt: now,
    weekPhases: ACCUMULATION_PHASES,
    days: [
      {
        id: "vs_chest_tri",
        name: "Chest & Tri",
        focus: "Pressing Volume & Triceps (No Back)",
        groups: [
          {
            id: "vs_ct1",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "vs_ct1_ex",
                name: "Incline Dumbbell Press",
                muscleGroup: "Chest",
                sets: 4,
                repRange: "8–10",
                restSeconds: 150,
                notes: "30° incline, deep stretch and controlled lockout.",
                alternatives: ["Incline Barbell Press", "Incline Machine Press"],
              },
            ],
          },
          {
            id: "vs_ct2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_ct2_ex",
                name: "Flat Machine Chest Press",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "8–12",
                restSeconds: 120,
                alternatives: ["Dumbbell Bench Press", "Barbell Bench Press"],
              },
            ],
          },
          {
            id: "vs_ct3",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "vs_ct3_ex",
                name: "Pec Deck Fly",
                muscleGroup: "Chest",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                dropCount: 2,
                notes: "Two quick drops on final set for full chest stretch & squeeze.",
                alternatives: ["Cable Chest Fly", "Dumbbell Fly"],
              },
            ],
          },
          {
            id: "vs_ct4",
            technique: "superset",
            title: "Triceps Stretch & Lockout Pair",
            restSeconds: 75,
            exercises: [
              {
                id: "vs_ct4_a",
                name: "Rope Triceps Pushdown",
                muscleGroup: "Triceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
              },
              {
                id: "vs_ct4_b",
                name: "Overhead Cable Extension",
                muscleGroup: "Triceps",
                sets: 3,
                repRange: "12–15",
                restSeconds: 75,
              },
            ],
          },
          {
            id: "vs_ct5",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "vs_ct5_ex",
                name: "Dip Machine",
                muscleGroup: "Triceps",
                sets: 1,
                repRange: "10–12",
                restSeconds: 90,
                restPauseSegments: 2,
                notes: "Stay upright to bias triceps. 15s mini-rests.",
                alternatives: ["Bodyweight Dips", "Close-Grip Push-Up"],
              },
            ],
          },
        ],
      },
      {
        id: "vs_back_bi",
        name: "Back & Bi",
        focus: "Lats, Mid-Back & Biceps (No Chest)",
        groups: [
          {
            id: "vs_bb1",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "vs_bb1_ex",
                name: "Weighted Pull-Up",
                muscleGroup: "Back",
                sets: 4,
                repRange: "6–10",
                restSeconds: 150,
                alternatives: ["Lat Pulldown", "Neutral-Grip Pulldown"],
              },
            ],
          },
          {
            id: "vs_bb2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_bb2_ex",
                name: "Chest-Supported Row",
                muscleGroup: "Back",
                sets: 3,
                repRange: "8–12",
                restSeconds: 120,
                notes: "Pad support saves lower back recovery for Hams & Deadlift day.",
                alternatives: ["T-Bar Row", "Seated Cable Row"],
              },
            ],
          },
          {
            id: "vs_bb3",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "vs_bb3_ex",
                name: "Seated Cable Row",
                muscleGroup: "Back",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                dropCount: 2,
              },
            ],
          },
          {
            id: "vs_bb4",
            technique: "superset",
            title: "Rear Delt & Brachialis Pair",
            restSeconds: 75,
            exercises: [
              {
                id: "vs_bb4_a",
                name: "Reverse Pec Deck",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "15–20",
                restSeconds: 75,
              },
              {
                id: "vs_bb4_b",
                name: "Dumbbell Hammer Curl",
                muscleGroup: "Biceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
              },
            ],
          },
          {
            id: "vs_bb5",
            technique: "rest-pause",
            restSeconds: 75,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "vs_bb5_ex",
                name: "Straight-Arm Pulldown",
                muscleGroup: "Back",
                sets: 1,
                repRange: "12–15",
                restSeconds: 75,
                restPauseSegments: 2,
              },
            ],
          },
        ],
      },
      {
        id: "vs_quads",
        name: "Quads",
        focus: "Quad Sweep & Calves",
        groups: [
          {
            id: "vs_q1",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "vs_q1_ex",
                name: "Front Squat",
                heavy: true,
                muscleGroup: "Quads",
                sets: 4,
                repRange: "6–8",
                restSeconds: 180,
                alternatives: ["Barbell Back Squat", "Hack Squat"],
              },
            ],
          },
          {
            id: "vs_q2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_q2_ex",
                name: "Leg Press (Narrow/Low)",
                muscleGroup: "Quads",
                sets: 3,
                repRange: "10–15",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "vs_q3",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "vs_q3_ex",
                name: "Leg Extension",
                muscleGroup: "Quads",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                dropCount: 2,
              },
            ],
          },
          {
            id: "vs_q4",
            technique: "superset",
            title: "Calf Volume Pair",
            restSeconds: 60,
            exercises: [
              {
                id: "vs_q4_a",
                name: "Standing Calf Raise",
                muscleGroup: "Calves",
                sets: 4,
                repRange: "12–15",
                restSeconds: 60,
              },
              {
                id: "vs_q4_b",
                name: "Seated Calf Raise",
                muscleGroup: "Calves",
                sets: 4,
                repRange: "15–20",
                restSeconds: 60,
              },
            ],
          },
        ],
      },
      {
        id: "vs_shoulders_arms",
        name: "Shoulders & Arms",
        focus: "Delts, Arms & Second Chest/Back Session",
        groups: [
          {
            id: "vs_sa1",
            technique: "straight",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_sa1_ex",
                name: "Seated Dumbbell Press",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "8–10",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "vs_sa2",
            technique: "giant",
            title: "3D Delt Giant Set",
            restSeconds: 90,
            exercises: [
              {
                id: "vs_sa2_a",
                name: "Dumbbell Lateral Raise",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
              {
                id: "vs_sa2_b",
                name: "Cable Face Pull",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "15–20",
                restSeconds: 90,
              },
              {
                id: "vs_sa2_c",
                name: "Dumbbell Upright Row",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "10–12",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "vs_sa5",
            technique: "superset",
            title: "Second Chest & Back Session",
            restSeconds: 90,
            exercises: [
              {
                id: "vs_sa5_a",
                name: "Cable Chest Fly",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
                alternatives: ["Pec Deck Fly", "Machine Chest Press"],
              },
              {
                id: "vs_sa5_b",
                name: "Lat Pulldown",
                muscleGroup: "Back",
                sets: 3,
                repRange: "10–12",
                restSeconds: 90,
                alternatives: ["Neutral-Grip Pulldown", "Straight-Arm Pulldown"],
              },
            ],
          },
          {
            id: "vs_sa3",
            technique: "superset",
            title: "Arm Pump Superset",
            restSeconds: 75,
            exercises: [
              {
                id: "vs_sa3_a",
                name: "EZ-Bar Curl",
                muscleGroup: "Biceps",
                sets: 3,
                repRange: "8–12",
                restSeconds: 75,
              },
              {
                id: "vs_sa3_b",
                name: "EZ-Bar Skullcrusher",
                muscleGroup: "Triceps",
                sets: 3,
                repRange: "10–12",
                restSeconds: 75,
              },
            ],
          },
          {
            id: "vs_sa4",
            technique: "drop",
            restSeconds: 75,
            exercises: [
              {
                id: "vs_sa4_ex",
                name: "Cable Hammer Curl",
                muscleGroup: "Biceps",
                sets: 2,
                repRange: "12–15",
                restSeconds: 75,
                dropCount: 2,
              },
            ],
          },
        ],
      },
      {
        id: "vs_hams_glutes",
        name: "Hams & Glutes",
        focus: "Deadlift, Hamstrings, Glutes & Adductors",
        groups: [
          {
            id: "vs_h1",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "vs_h1_ex",
                name: "Barbell Deadlift",
                heavy: true,
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "5–6",
                restSeconds: 180,
                alternatives: ["Trap Bar Deadlift", "Sumo Deadlift"],
              },
            ],
          },
          {
            id: "vs_h2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_h2_ex",
                name: "Bulgarian Split Squat",
                muscleGroup: "Glutes",
                sets: 3,
                repRange: "8–12",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "vs_h3",
            technique: "giant",
            title: "Posterior & Adductor Circuit",
            restSeconds: 120,
            exercises: [
              {
                id: "vs_h3_a",
                name: "Seated Leg Curl",
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "10–12",
                restSeconds: 120,
              },
              {
                id: "vs_h3_b",
                name: "Hip Adductor Machine",
                muscleGroup: "Adductors",
                sets: 3,
                repRange: "12–15",
                restSeconds: 120,
              },
              {
                id: "vs_h3_c",
                name: "Barbell Hip Thrust",
                muscleGroup: "Glutes",
                sets: 3,
                repRange: "10–12",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "vs_h4",
            technique: "rest-pause",
            restSeconds: 75,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "vs_h4_ex",
                name: "45° Back Extension",
                muscleGroup: "Hamstrings",
                sets: 1,
                repRange: "12–15",
                restSeconds: 75,
                restPauseSegments: 2,
              },
            ],
          },
          {
            id: "vs_h_abs",
            technique: "superset",
            title: "Core Finisher",
            restSeconds: 60,
            exercises: [
              {
                id: "vs_h_abs_a",
                name: "Cable Crunch",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–15",
                restSeconds: 60,
                alternatives: ["Ab Wheel Rollout", "Weighted Crunch"],
              },
              {
                id: "vs_h_abs_b",
                name: "Hanging Knee Raise",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–20",
                restSeconds: 60,
                alternatives: ["Captain's Chair Raise", "Reverse Crunch"],
              },
            ],
          },
        ],
      },
    ],
  };

  // BLOCK 3 (Weeks 9–12): Mechanical Tension & Strength
  const heavyTension: WorkoutProgram = {
    id: "prog_strength_4wk",
    name: "Heavy Tension Split",
    description:
      "Block 3 (Weeks 9–12): Lower rep straight sets on core compounds to spike strength, paired with targeted Quads/Calves and Hams/Glutes/Adductors hypertrophy.",
    durationWeeks: 4,
    createdAt: now,
    updatedAt: now,
    weekPhases: STRENGTH_PHASES,
    days: [
      {
        id: "ht_upper_a",
        name: "Heavy Upper",
        focus: "Bench, Rows & Heavy Pressing",
        groups: [
          {
            id: "ht_ua1",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "ht_ua1_ex",
                name: "Barbell Bench Press",
                heavy: true,
                muscleGroup: "Chest",
                sets: 4,
                repRange: "4–6",
                restSeconds: 180,
              },
            ],
          },
          {
            id: "ht_ua2",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "ht_ua2_ex",
                name: "Pendlay Row",
                heavy: true,
                muscleGroup: "Back",
                sets: 4,
                repRange: "5–8",
                restSeconds: 150,
              },
            ],
          },
          {
            id: "ht_ua3",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ht_ua3_ex",
                name: "Standing Barbell Press",
                heavy: true,
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "6–8",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ht_ua4",
            technique: "superset",
            title: "Upper Arm Tension Pair",
            restSeconds: 90,
            exercises: [
              {
                id: "ht_ua4_a",
                name: "Close-Grip Bench Press",
                muscleGroup: "Triceps",
                sets: 3,
                repRange: "6–10",
                restSeconds: 90,
              },
              {
                id: "ht_ua4_b",
                name: "Weighted Chin-Up",
                muscleGroup: "Biceps",
                sets: 3,
                repRange: "6–10",
                restSeconds: 90,
              },
            ],
          },
        ],
      },
      {
        id: "ht_quads",
        name: "Quads",
        focus: "Heavy Squat & Calf Strength",
        groups: [
          {
            id: "ht_q1",
            technique: "straight",
            restSeconds: 210,
            exercises: [
              {
                id: "ht_q1_ex",
                name: "Barbell Back Squat",
                heavy: true,
                muscleGroup: "Quads",
                sets: 4,
                repRange: "5–6",
                restSeconds: 210,
              },
            ],
          },
          {
            id: "ht_q2",
            technique: "normal",
            restSeconds: 150,
            exercises: [
              {
                id: "ht_q2_ex",
                name: "Hack Squat",
                muscleGroup: "Quads",
                sets: 3,
                repRange: "6–10",
                restSeconds: 150,
              },
            ],
          },
          {
            id: "ht_q3",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ht_q3_ex",
                name: "Leg Extension",
                muscleGroup: "Quads",
                sets: 2,
                repRange: "10–12",
                restSeconds: 90,
                dropCount: 2,
              },
            ],
          },
          {
            id: "ht_q4",
            technique: "straight",
            restSeconds: 90,
            exercises: [
              {
                id: "ht_q4_ex",
                name: "Standing Calf Raise",
                muscleGroup: "Calves",
                sets: 4,
                repRange: "8–12",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "ht_q5",
            technique: "rest-pause",
            restSeconds: 75,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ht_q5_ex",
                name: "Seated Calf Raise",
                muscleGroup: "Calves",
                sets: 1,
                repRange: "12–15",
                restSeconds: 75,
                restPauseSegments: 2,
              },
            ],
          },
        ],
      },
      {
        id: "ht_upper_b",
        name: "Upper Pump",
        focus: "Hypertrophy Angles & Weak Points",
        groups: [
          {
            id: "ht_ub1",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ht_ub1_ex",
                name: "Incline Dumbbell Press",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "8–12",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ht_ub2",
            technique: "normal",
            restSeconds: 105,
            exercises: [
              {
                id: "ht_ub2_ex",
                name: "Chest-Supported Row",
                muscleGroup: "Back",
                sets: 3,
                repRange: "8–12",
                restSeconds: 105,
              },
            ],
          },
          {
            id: "ht_ub3",
            technique: "giant",
            title: "Upper Density Giant Set",
            restSeconds: 90,
            exercises: [
              {
                id: "ht_ub3_a",
                name: "Cable Chest Fly",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
              {
                id: "ht_ub3_b",
                name: "Cable Lateral Raise",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
              {
                id: "ht_ub3_c",
                name: "Cable Face Pull",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "15–20",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "ht_ub4",
            technique: "drop",
            restSeconds: 75,
            exercises: [
              {
                id: "ht_ub4_ex",
                name: "Rope Triceps Pushdown",
                muscleGroup: "Triceps",
                sets: 2,
                repRange: "10–12",
                restSeconds: 75,
                dropCount: 2,
              },
            ],
          },
        ],
      },
      {
        id: "ht_hams_glutes",
        name: "Hams & Glutes",
        focus: "Heavy Deadlift, Glutes & Adductors",
        groups: [
          {
            id: "ht_h1",
            technique: "straight",
            restSeconds: 210,
            exercises: [
              {
                id: "ht_h1_ex",
                name: "Barbell Deadlift",
                heavy: true,
                muscleGroup: "Hamstrings",
                sets: 4,
                repRange: "3–5",
                restSeconds: 210,
                notes: "Peak strength triples to fives. Full reset every rep.",
                alternatives: ["Trap Bar Deadlift", "Sumo Deadlift"],
              },
            ],
          },
          {
            id: "ht_h2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ht_h2_ex",
                name: "Barbell Hip Thrust",
                muscleGroup: "Glutes",
                sets: 3,
                repRange: "6–10",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ht_h3",
            technique: "superset",
            title: "Hamstring & Adductor Pair",
            restSeconds: 90,
            exercises: [
              {
                id: "ht_h3_a",
                name: "Seated Leg Curl",
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "8–12",
                restSeconds: 90,
              },
              {
                id: "ht_h3_b",
                name: "Hip Adductor Machine",
                muscleGroup: "Adductors",
                sets: 3,
                repRange: "10–15",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "ht_h4",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 20,
            exercises: [
              {
                id: "ht_h4_ex",
                name: "Dumbbell Romanian Deadlift",
                muscleGroup: "Hamstrings",
                sets: 1,
                repRange: "10–12",
                restSeconds: 90,
                restPauseSegments: 2,
              },
            ],
          },
          {
            id: "ht_h_abs",
            technique: "superset",
            title: "Core Finisher",
            restSeconds: 60,
            exercises: [
              {
                id: "ht_h_abs_a",
                name: "Cable Crunch",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–15",
                restSeconds: 60,
                alternatives: ["Ab Wheel Rollout", "Weighted Crunch"],
              },
              {
                id: "ht_h_abs_b",
                name: "Hanging Knee Raise",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–20",
                restSeconds: 60,
                alternatives: ["Captain's Chair Raise", "Reverse Crunch"],
              },
            ],
          },
        ],
      },
    ],
  };

  // BLOCK 4 (Weeks 13–16): Golden Era 6-Day Density Split
  const goldenEra: WorkoutProgram = {
    id: "prog_golden_era_4wk",
    name: "Golden Era 6-Day Split",
    description:
      "Block 4 (Weeks 13–16): Classic body-part split loaded with supersets, tri-sets, drop sets, separate Quads/Calves and Hams/Glutes/Adductors days.",
    durationWeeks: 4,
    createdAt: now,
    updatedAt: now,
    weekPhases: DENSITY_PHASES,
    days: [
      {
        id: "ge_chest",
        name: "Chest",
        focus: "Classic Mass & Stretch",
        groups: [
          {
            id: "ge_c1",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "ge_c1_ex",
                name: "Flat Barbell Bench Press",
                heavy: true,
                muscleGroup: "Chest",
                sets: 4,
                repRange: "6–8",
                restSeconds: 150,
                alternatives: ["Dumbbell Bench Press", "Machine Chest Press"],
              },
            ],
          },
          {
            id: "ge_c2",
            technique: "superset",
            title: "Upper Chest & Pullover Pair",
            restSeconds: 90,
            exercises: [
              {
                id: "ge_c2_a",
                name: "Incline Dumbbell Press",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "8–12",
                restSeconds: 90,
              },
              {
                id: "ge_c2_b",
                name: "Dumbbell Pullover",
                muscleGroup: "Chest",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "ge_c3",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ge_c3_ex",
                name: "Pec Deck Fly",
                muscleGroup: "Chest",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                dropCount: 2,
              },
            ],
          },
        ],
      },
      {
        id: "ge_back",
        name: "Back",
        focus: "Width & Thickness",
        groups: [
          {
            id: "ge_b1",
            technique: "straight",
            restSeconds: 150,
            exercises: [
              {
                id: "ge_b1_ex",
                name: "Wide-Grip Lat Pulldown",
                muscleGroup: "Back",
                sets: 4,
                repRange: "8–12",
                restSeconds: 150,
              },
            ],
          },
          {
            id: "ge_b2",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ge_b2_ex",
                name: "T-Bar Row",
                muscleGroup: "Back",
                sets: 3,
                repRange: "8–10",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ge_b4",
            technique: "normal",
            restSeconds: 105,
            exercises: [
              {
                id: "ge_b4_ex",
                name: "Seated Cable Row",
                muscleGroup: "Back",
                sets: 3,
                repRange: "10–12",
                restSeconds: 105,
                alternatives: ["Chest-Supported Row", "Machine Row"],
              },
            ],
          },
          {
            id: "ge_b3",
            technique: "rest-pause",
            restSeconds: 90,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ge_b3_ex",
                name: "Straight-Arm Pulldown",
                muscleGroup: "Back",
                sets: 1,
                repRange: "12–15",
                restSeconds: 90,
                restPauseSegments: 2,
              },
            ],
          },
        ],
      },
      {
        id: "ge_shoulders",
        name: "Shoulders",
        focus: "Capped Delts & Traps",
        groups: [
          {
            id: "ge_s1",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ge_s1_ex",
                name: "Standing Barbell Press",
                heavy: true,
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "6–8",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ge_s2",
            technique: "giant",
            title: "Classic Delt Tri-Set",
            restSeconds: 90,
            exercises: [
              {
                id: "ge_s2_a",
                name: "Dumbbell Lateral Raise",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
              {
                id: "ge_s2_b",
                name: "Front Plate Raise",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "12–15",
                restSeconds: 90,
              },
              {
                id: "ge_s2_c",
                name: "Bent-Over Rear Delt Fly",
                muscleGroup: "Shoulders",
                sets: 3,
                repRange: "15–20",
                restSeconds: 90,
              },
            ],
          },
        ],
      },
      {
        id: "ge_quads",
        name: "Quads",
        focus: "Quad Sweep & Calves",
        groups: [
          {
            id: "ge_q1",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "ge_q1_ex",
                name: "Hack Squat",
                muscleGroup: "Quads",
                sets: 4,
                repRange: "8–10",
                restSeconds: 180,
              },
            ],
          },
          {
            id: "ge_q4",
            technique: "normal",
            restSeconds: 120,
            exercises: [
              {
                id: "ge_q4_ex",
                name: "Leg Press (Narrow/Low)",
                muscleGroup: "Quads",
                sets: 3,
                repRange: "10–15",
                restSeconds: 120,
                alternatives: ["Bulgarian Split Squat", "Smith Machine Squat"],
              },
            ],
          },
          {
            id: "ge_q2",
            technique: "drop",
            restSeconds: 90,
            exercises: [
              {
                id: "ge_q2_ex",
                name: "Leg Extension",
                muscleGroup: "Quads",
                sets: 2,
                repRange: "12–15",
                restSeconds: 90,
                dropCount: 2,
              },
            ],
          },
          {
            id: "ge_q3",
            technique: "superset",
            title: "Calf Superset",
            restSeconds: 75,
            exercises: [
              {
                id: "ge_q3_a",
                name: "Standing Calf Raise",
                muscleGroup: "Calves",
                sets: 3,
                repRange: "12–15",
                restSeconds: 75,
              },
              {
                id: "ge_q3_b",
                name: "Seated Calf Raise",
                muscleGroup: "Calves",
                sets: 3,
                repRange: "15–20",
                restSeconds: 75,
              },
            ],
          },
        ],
      },
      {
        id: "ge_arms",
        name: "Arms",
        focus: "Biceps & Triceps Pump",
        groups: [
          {
            id: "ge_a1",
            technique: "superset",
            title: "Heavy Arm Superset",
            restSeconds: 90,
            exercises: [
              {
                id: "ge_a1_a",
                name: "Barbell Curl",
                muscleGroup: "Biceps",
                sets: 4,
                repRange: "8–10",
                restSeconds: 90,
              },
              {
                id: "ge_a1_b",
                name: "Close-Grip Bench Press",
                muscleGroup: "Triceps",
                sets: 4,
                repRange: "8–10",
                restSeconds: 90,
              },
            ],
          },
          {
            id: "ge_a2",
            technique: "drop",
            restSeconds: 75,
            exercises: [
              {
                id: "ge_a2_ex",
                name: "Cable Triceps Pushdown",
                muscleGroup: "Triceps",
                sets: 2,
                repRange: "12–15",
                restSeconds: 75,
                dropCount: 2,
              },
            ],
          },
          {
            id: "ge_a3",
            technique: "rest-pause",
            restSeconds: 75,
            restPauseSeconds: 15,
            exercises: [
              {
                id: "ge_a3_ex",
                name: "Concentration Curl",
                muscleGroup: "Biceps",
                sets: 1,
                repRange: "10–12",
                restSeconds: 75,
                restPauseSegments: 2,
              },
            ],
          },
        ],
      },
      {
        id: "ge_hams_glutes",
        name: "Hams & Glutes",
        focus: "Deadlift, Hamstrings, Glutes & Adductors",
        groups: [
          {
            id: "ge_h1",
            technique: "straight",
            restSeconds: 180,
            exercises: [
              {
                id: "ge_h1_ex",
                name: "Barbell Deadlift",
                heavy: true,
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "5–6",
                restSeconds: 180,
              },
            ],
          },
          {
            id: "ge_h2",
            technique: "giant",
            title: "Hams, Glutes & Adductors Tri-Set",
            restSeconds: 120,
            exercises: [
              {
                id: "ge_h2_a",
                name: "Seated Leg Curl",
                muscleGroup: "Hamstrings",
                sets: 3,
                repRange: "10–12",
                restSeconds: 120,
              },
              {
                id: "ge_h2_b",
                name: "Barbell Hip Thrust",
                muscleGroup: "Glutes",
                sets: 3,
                repRange: "10–12",
                restSeconds: 120,
              },
              {
                id: "ge_h2_c",
                name: "Hip Adductor Machine",
                muscleGroup: "Adductors",
                sets: 3,
                repRange: "12–15",
                restSeconds: 120,
              },
            ],
          },
          {
            id: "ge_h_abs",
            technique: "superset",
            title: "Core Finisher",
            restSeconds: 60,
            exercises: [
              {
                id: "ge_h_abs_a",
                name: "Cable Crunch",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–15",
                restSeconds: 60,
                alternatives: ["Ab Wheel Rollout", "Weighted Crunch"],
              },
              {
                id: "ge_h_abs_b",
                name: "Hanging Knee Raise",
                muscleGroup: "Abs",
                sets: 3,
                repRange: "12–20",
                restSeconds: 60,
                alternatives: ["Captain's Chair Raise", "Reverse Crunch"],
              },
            ],
          },
        ],
      },
    ],
  };

  // BLOCK 5 (Weeks 17–20): PPLUL Peak Intensification
  const peakBlock: WorkoutProgram = {
    ...structuredClone(pplul),
    id: "prog_peak_4wk",
    name: "PPLUL Peak Finale",
    description:
      "Block 5 (Weeks 17–20): Return to your foundational lifts heavier and sharper than Block 1 to cap off the 20-week transformation.",
    weekPhases: PEAK_PHASES,
    createdAt: now,
    updatedAt: now,
  };

  return [pplul, volumeSplit, heavyTension, goldenEra, peakBlock].map((p) => ({
    ...p,
    days: p.days.map((d) => ({ ...d, cardio: DAY_CARDIO[d.id] })),
  }));
}

export function createDefaultPlanSlots(): PlanBlockSlot[] {
  return [
    {
      blockNumber: 1,
      startWeek: 1,
      endWeek: 4,
      title: "Block 1 · Foundation",
      focus: "Calibration, Quads/Calves & Deadlift base",
      programId: "prog_pplul_4wk",
    },
    {
      blockNumber: 2,
      startWeek: 5,
      endWeek: 8,
      title: "Block 2 · Volume Build",
      focus: "Separate Chest/Tri & Back/Bi for clean recovery",
      programId: "prog_volume_split_4wk",
    },
    {
      blockNumber: 3,
      startWeek: 9,
      endWeek: 12,
      title: "Block 3 · Heavy Tension",
      focus: "Lower-rep strength focus on core lifts",
      programId: "prog_strength_4wk",
    },
    {
      blockNumber: 4,
      startWeek: 13,
      endWeek: 16,
      title: "Block 4 · Classic Density",
      focus: "Golden Era 6-day pump & tri-sets",
      programId: "prog_golden_era_4wk",
    },
    {
      blockNumber: 5,
      startWeek: 17,
      endWeek: 20,
      title: "Block 5 · Peak Finale",
      focus: "Beat every Block 1 baseline for Week 20",
      programId: "prog_peak_4wk",
    },
  ];
}

export function createInitialCycle(program: WorkoutProgram): ProgramCycle {
  return {
    id: "cycle_1",
    programId: program.id,
    programName: program.name,
    cycleNumber: 1,
    blockNumber: 1,
    startDate: new Date().toISOString(),
    status: "active",
  };
}
