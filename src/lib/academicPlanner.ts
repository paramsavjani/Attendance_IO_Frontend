import type { TimetableSlot } from "@/types/attendance";

/**
 * Pillar 2: Academic Planner
 * - SPI / CPI Goal Planner
 * - Marks & End-Sem Target Calculator
 * - Smart Free-Slot Day Planner
 *
 * 100% client-side and offline via student-scoped localStorage.
 */

// ── Configurable Grade Scale ─────────────────────────────────────────────────

export interface GradeScaleEntry {
  /** Letter grade code (e.g. "AA", "AB"). */
  code: string;
  /** Grade point value on the institute scale (e.g. 0–10). */
  points: number;
  /** Default minimum overall percentage used for marks-to-grade targets. */
  minPercent: number;
}

/**
 * Single configurable grade-to-point mapping constant.
 * Adjust points or default percentage cutoffs here to match your grading policy.
 */
export const GRADE_SCALE: readonly GradeScaleEntry[] = [
  { code: "AA", points: 10, minPercent: 90 },
  { code: "AB", points: 9, minPercent: 80 },
  { code: "BB", points: 8, minPercent: 70 },
  { code: "BC", points: 7, minPercent: 60 },
  { code: "CC", points: 6, minPercent: 50 },
  { code: "CD", points: 5, minPercent: 45 },
  { code: "DD", points: 4, minPercent: 40 },
  { code: "F", points: 0, minPercent: 0 },
] as const;

export const DEFAULT_SUBJECT_CREDITS = 3;

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

export interface LectureSlotTime {
  index: number;
  startTime: string;
  endTime: string;
}

/** Used only if no backend TIME_SLOTS response has been cached yet. */
export const DEFAULT_FALLBACK_LECTURE_SLOTS: readonly LectureSlotTime[] = [
  { index: 0, startTime: "08:00", endTime: "08:50" },
  { index: 1, startTime: "09:00", endTime: "09:50" },
  { index: 2, startTime: "10:00", endTime: "10:50" },
  { index: 3, startTime: "11:00", endTime: "11:50" },
  { index: 4, startTime: "12:00", endTime: "12:50" },
  { index: 5, startTime: "14:00", endTime: "14:50" },
  { index: 6, startTime: "15:00", endTime: "15:50" },
  { index: 7, startTime: "16:00", endTime: "16:50" },
  { index: 8, startTime: "17:00", endTime: "17:50" },
] as const;

export function sortedScaleAscending(
  scale: readonly GradeScaleEntry[] = GRADE_SCALE,
): GradeScaleEntry[] {
  return [...scale].sort((a, b) => a.points - b.points);
}

export function findGradeByCode(
  code: string | null | undefined,
  scale: readonly GradeScaleEntry[] = GRADE_SCALE,
): GradeScaleEntry | undefined {
  if (!code) return undefined;
  return scale.find((g) => g.code === code);
}

export function maxGradePoints(
  scale: readonly GradeScaleEntry[] = GRADE_SCALE,
): number {
  return scale.reduce((max, g) => (g.points > max ? g.points : max), 0);
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

// ── 1. SPI / CPI Goal Planner ────────────────────────────────────────────────

export interface PlannerSubjectInput {
  id: string;
  code: string;
  name: string;
  /** Credits for this subject; 0 marks a non-graded / audit course. */
  credits: number;
}

export interface GradedSubjectInput extends PlannerSubjectInput {
  gradeCode: string;
}

export interface SpiCalculation {
  totalCredits: number;
  totalWeightedPoints: number;
  spi: number | null;
}

export interface CpiCalculation extends SpiCalculation {
  pastCredits: number;
  semesterCredits: number;
  semesterSpi: number | null;
  cpi: number | null;
}

export function calculateSpi(
  subjects: readonly GradedSubjectInput[],
  scale: readonly GradeScaleEntry[] = GRADE_SCALE,
): SpiCalculation {
  let totalCredits = 0;
  let totalWeightedPoints = 0;

  for (const s of subjects) {
    const credits = Number.isFinite(s.credits) ? Math.max(0, s.credits) : 0;
    if (credits === 0) continue; // Audit / non-graded
    const grade = findGradeByCode(s.gradeCode, scale);
    if (!grade) continue;
    totalCredits += credits;
    totalWeightedPoints += credits * grade.points;
  }

  return {
    totalCredits: roundTo(totalCredits, 2),
    totalWeightedPoints: roundTo(totalWeightedPoints, 4),
    spi: totalCredits > 0 ? roundTo(totalWeightedPoints / totalCredits, 2) : null,
  };
}

export function calculateCpi(
  pastCredits: number,
  pastCpi: number,
  subjects: readonly GradedSubjectInput[],
  scale: readonly GradeScaleEntry[] = GRADE_SCALE,
): CpiCalculation {
  const maxPts = maxGradePoints(scale);
  const safePastCredits = Number.isFinite(pastCredits)
    ? Math.max(0, pastCredits)
    : 0;
  const safePastCpi = Number.isFinite(pastCpi)
    ? Math.min(Math.max(0, pastCpi), maxPts)
    : 0;

  const sem = calculateSpi(subjects, scale);
  const totalCredits = safePastCredits + sem.totalCredits;
  const totalWeightedPoints =
    safePastCredits * safePastCpi + sem.totalWeightedPoints;

  return {
    pastCredits: roundTo(safePastCredits, 2),
    semesterCredits: sem.totalCredits,
    semesterSpi: sem.spi,
    totalCredits: roundTo(totalCredits, 2),
    totalWeightedPoints: roundTo(totalWeightedPoints, 4),
    cpi: totalCredits > 0 ? roundTo(totalWeightedPoints / totalCredits, 2) : null,
  };
}

export type GoalPlannerMode = "spi" | "cpi";

export type PlannedSubjectStatus = "audit" | "locked" | "planned";

export interface PlannedSubjectGrade {
  subjectId: string;
  code: string;
  name: string;
  credits: number;
  status: PlannedSubjectStatus;
  grade: GradeScaleEntry | null;
}

export interface TargetGradePlanInput {
  mode: GoalPlannerMode;
  target: number;
  pastCredits?: number;
  pastCpi?: number;
  subjects: readonly PlannerSubjectInput[];
  lockedGrades?: Record<string, string>;
  scale?: readonly GradeScaleEntry[];
}

export interface TargetGradePlanResult {
  mode: GoalPlannerMode;
  target: number;
  achievable: boolean;
  /** True when the target is already met even with minimum grades on unlocked subjects. */
  alreadyAchieved: boolean;
  /** True when the student has no graded (>0 credit) subjects in this semester. */
  noGradedSubjects: boolean;
  grades: PlannedSubjectGrade[];
  projectedSpi: number | null;
  projectedCpi: number | null;
  maxAchievableSpi: number | null;
  maxAchievableCpi: number | null;
  /** Average grade points needed across unlocked graded subjects (null if none unlocked). */
  requiredAverageUnlockedPoints: number | null;
  /** Shortfall in SPI/CPI units when not achievable (> 0). */
  shortfall: number;
  gradedCredits: number;
  lockedCredits: number;
  unlockedCredits: number;
}

export function planTargetGrades({
  mode,
  target,
  pastCredits = 0,
  pastCpi = 0,
  subjects,
  lockedGrades = {},
  scale = GRADE_SCALE,
}: TargetGradePlanInput): TargetGradePlanResult {
  const asc = sortedScaleAscending(scale);
  if (asc.length === 0) {
    return {
      mode,
      target,
      achievable: false,
      alreadyAchieved: false,
      noGradedSubjects: true,
      grades: [],
      projectedSpi: null,
      projectedCpi: null,
      maxAchievableSpi: null,
      maxAchievableCpi: null,
      requiredAverageUnlockedPoints: null,
      shortfall: Math.max(0, target),
      gradedCredits: 0,
      lockedCredits: 0,
      unlockedCredits: 0,
    };
  }

  const minGrade = asc[0];
  const maxGrade = asc[asc.length - 1];
  const clampedTarget = Number.isFinite(target)
    ? Math.min(Math.max(0, target), maxGrade.points)
    : 0;
  const safePastCredits =
    mode === "cpi" && Number.isFinite(pastCredits)
      ? Math.max(0, pastCredits)
      : 0;
  const safePastCpi =
    mode === "cpi" && Number.isFinite(pastCpi)
      ? Math.min(Math.max(0, pastCpi), maxGrade.points)
      : 0;

  const audit: PlannerSubjectInput[] = [];
  const locked: Array<{ subject: PlannerSubjectInput; grade: GradeScaleEntry }> = [];
  const unlocked: PlannerSubjectInput[] = [];

  for (const s of subjects) {
    const credits = Number.isFinite(s.credits) ? Math.max(0, s.credits) : 0;
    const normalized = { ...s, credits };
    if (credits === 0) {
      audit.push(normalized);
      continue;
    }
    const lockedEntry = findGradeByCode(lockedGrades[s.id], asc);
    if (lockedEntry) {
      locked.push({ subject: normalized, grade: lockedEntry });
    } else {
      unlocked.push(normalized);
    }
  }

  const lockedCredits = locked.reduce((sum, x) => sum + x.subject.credits, 0);
  const lockedPoints = locked.reduce(
    (sum, x) => sum + x.subject.credits * x.grade.points,
    0,
  );
  const unlockedCredits = unlocked.reduce((sum, s) => sum + s.credits, 0);
  const gradedCredits = lockedCredits + unlockedCredits;

  const pastPoints = safePastCredits * safePastCpi;
  const totalModeCredits =
    mode === "cpi" ? safePastCredits + gradedCredits : gradedCredits;

  const maxUnlockedPoints = unlockedCredits * maxGrade.points;
  const maxSemPoints = lockedPoints + maxUnlockedPoints;
  const maxAchievableSpi =
    gradedCredits > 0 ? roundTo(maxSemPoints / gradedCredits, 2) : null;
  const maxAchievableCpi =
    safePastCredits + gradedCredits > 0
      ? roundTo((pastPoints + maxSemPoints) / (safePastCredits + gradedCredits), 2)
      : null;

  const buildResult = (
    assignedIndices: Map<string, number>,
    achievable: boolean,
    alreadyAchieved: boolean,
  ): TargetGradePlanResult => {
    const grades: PlannedSubjectGrade[] = subjects.map((s) => {
      const credits = Number.isFinite(s.credits) ? Math.max(0, s.credits) : 0;
      if (credits === 0) {
        return {
          subjectId: s.id,
          code: s.code,
          name: s.name,
          credits: 0,
          status: "audit",
          grade: null,
        };
      }
      const lockedEntry = findGradeByCode(lockedGrades[s.id], asc);
      if (lockedEntry) {
        return {
          subjectId: s.id,
          code: s.code,
          name: s.name,
          credits,
          status: "locked",
          grade: lockedEntry,
        };
      }
      const idx = assignedIndices.get(s.id) ?? 0;
      return {
        subjectId: s.id,
        code: s.code,
        name: s.name,
        credits,
        status: "planned",
        grade: asc[idx],
      };
    });

    const semPoints = grades.reduce(
      (sum, g) => sum + (g.grade ? g.credits * g.grade.points : 0),
      0,
    );
    const projectedSpi =
      gradedCredits > 0 ? roundTo(semPoints / gradedCredits, 2) : null;
    const projectedCpi =
      safePastCredits + gradedCredits > 0
        ? roundTo((pastPoints + semPoints) / (safePastCredits + gradedCredits), 2)
        : null;

    const achievedMetric =
      mode === "cpi" ? projectedCpi ?? 0 : projectedSpi ?? 0;
    const shortfall = achievable
      ? 0
      : roundTo(Math.max(0, clampedTarget - achievedMetric), 2);

    const requiredTotalPoints = clampedTarget * totalModeCredits;
    const requiredUnlockedPoints =
      requiredTotalPoints - (mode === "cpi" ? pastPoints : 0) - lockedPoints;
    const requiredAverageUnlockedPoints =
      unlockedCredits > 0
        ? roundTo(requiredUnlockedPoints / unlockedCredits, 2)
        : null;

    return {
      mode,
      target: roundTo(clampedTarget, 2),
      achievable,
      alreadyAchieved,
      noGradedSubjects: gradedCredits === 0,
      grades,
      projectedSpi,
      projectedCpi,
      maxAchievableSpi,
      maxAchievableCpi,
      requiredAverageUnlockedPoints,
      shortfall,
      gradedCredits: roundTo(gradedCredits, 2),
      lockedCredits: roundTo(lockedCredits, 2),
      unlockedCredits: roundTo(unlockedCredits, 2),
    };
  };

  if (totalModeCredits === 0 || (mode === "spi" && gradedCredits === 0)) {
    return buildResult(new Map(), false, false);
  }

  const requiredTotalPoints = clampedTarget * totalModeCredits;
  const fixedPoints = (mode === "cpi" ? pastPoints : 0) + lockedPoints;
  const requiredUnlockedPoints = requiredTotalPoints - fixedPoints;
  const minUnlockedPoints = unlockedCredits * minGrade.points;
  const EPS = 1e-9;

  // Nothing left to distribute
  if (unlockedCredits === 0) {
    const achievable = fixedPoints + EPS >= requiredTotalPoints;
    return buildResult(new Map(), achievable, achievable);
  }

  // Impossible even with max grade in every unlocked subject
  if (requiredUnlockedPoints > maxUnlockedPoints + EPS) {
    const allMax = new Map<string, number>();
    for (const s of unlocked) allMax.set(s.id, asc.length - 1);
    return buildResult(allMax, false, false);
  }

  // Target already satisfied with minimum grade on all unlocked subjects
  if (requiredUnlockedPoints <= minUnlockedPoints + EPS) {
    const allMin = new Map<string, number>();
    for (const s of unlocked) allMin.set(s.id, 0);
    return buildResult(allMin, true, true);
  }

  // Balanced distribution:
  // 1) Start every unlocked subject at the highest grade <= required average points.
  const avgNeeded = requiredUnlockedPoints / unlockedCredits;
  let baseIdx = 0;
  for (let i = 0; i < asc.length; i++) {
    if (asc[i].points <= avgNeeded + EPS) {
      baseIdx = i;
    }
  }

  const assigned = new Map<string, number>();
  let currentUnlockedPoints = 0;
  for (const s of unlocked) {
    assigned.set(s.id, baseIdx);
    currentUnlockedPoints += s.credits * asc[baseIdx].points;
  }

  // 2) Step up the lowest-graded subject(s) until requiredUnlockedPoints is met.
  let guard = unlocked.length * asc.length + 10;
  while (currentUnlockedPoints < requiredUnlockedPoints - EPS && guard-- > 0) {
    const upgradable = unlocked.filter(
      (s) => (assigned.get(s.id) ?? 0) < asc.length - 1,
    );
    if (upgradable.length === 0) break;

    const minCurrentIdx = Math.min(
      ...upgradable.map((s) => assigned.get(s.id) ?? 0),
    );
    const tier = upgradable.filter(
      (s) => (assigned.get(s.id) ?? 0) === minCurrentIdx,
    );

    const deficit = requiredUnlockedPoints - currentUnlockedPoints;
    const stepGain = (s: PlannerSubjectInput) => {
      const idx = assigned.get(s.id) ?? 0;
      return s.credits * (asc[idx + 1].points - asc[idx].points);
    };

    const finishing = tier
      .filter((s) => stepGain(s) + EPS >= deficit)
      .sort((a, b) => stepGain(a) - stepGain(b));

    const chosen =
      finishing.length > 0
        ? finishing[0]
        : [...tier].sort((a, b) => stepGain(b) - stepGain(a))[0];

    const oldIdx = assigned.get(chosen.id) ?? 0;
    const newIdx = oldIdx + 1;
    assigned.set(chosen.id, newIdx);
    currentUnlockedPoints +=
      chosen.credits * (asc[newIdx].points - asc[oldIdx].points);
  }

  // 3) Trim unnecessary overshoot while keeping the target met (step down highest first).
  const byHighest = [...unlocked].sort((a, b) => {
    const diff = (assigned.get(b.id) ?? 0) - (assigned.get(a.id) ?? 0);
    return diff !== 0 ? diff : a.credits - b.credits;
  });
  for (const s of byHighest) {
    let idx = assigned.get(s.id) ?? 0;
    while (idx > 0) {
      const drop = s.credits * (asc[idx].points - asc[idx - 1].points);
      if (currentUnlockedPoints - drop + EPS >= requiredUnlockedPoints) {
        idx -= 1;
        assigned.set(s.id, idx);
        currentUnlockedPoints -= drop;
      } else {
        break;
      }
    }
  }

  return buildResult(assigned, true, false);
}

// ── 2. Marks & End-Sem Target Calculator ─────────────────────────────────────

export interface MarksComponent {
  id: string;
  name: string;
  /** Percentage weight of this component out of 100 (e.g. 40 for 40%). */
  weight: number;
  /** Maximum raw marks for this component (e.g. 50, 100). */
  maxMarks: number;
  /** Raw marks scored so far, or null if not yet graded / upcoming. */
  scoredMarks: number | null;
  /** True for the component whose required marks we are solving for (typically End-Sem). */
  isTarget?: boolean;
}

export const DEFAULT_MARKS_COMPONENTS: readonly MarksComponent[] = [
  { id: "quiz", name: "Quiz", weight: 15, maxMarks: 30, scoredMarks: null },
  { id: "lab", name: "Lab / Assignment", weight: 20, maxMarks: 50, scoredMarks: null },
  { id: "insem", name: "In-Sem", weight: 25, maxMarks: 50, scoredMarks: null },
  { id: "endsem", name: "End-Sem", weight: 40, maxMarks: 100, scoredMarks: null, isTarget: true },
] as const;

export type MarksProjectionStatus =
  | "achieved"
  | "achievable"
  | "impossible"
  | "invalid_weights"
  | "no_target";

export interface MarksProjectionResult {
  status: MarksProjectionStatus;
  totalWeight: number;
  targetComponent: MarksComponent | null;
  targetTotalPercent: number;
  /** Weighted percentage points already secured from scored non-target components. */
  earnedWeighted: number;
  /** Sum of weights of non-target components that have valid scores entered. */
  scoredWeight: number;
  /** Sum of weights of non-target components still left blank. */
  pendingOtherWeight: number;
  /** Weighted points still needed from the target component (clamped >= 0 for display). */
  neededWeighted: number;
  /** Percentage required on the target component (e.g. 72.5 means 72.5%). */
  neededPercentInTarget: number | null;
  /** Exact raw marks needed in the target component (out of its maxMarks). */
  neededRawMarks: number | null;
  /** Highest total % achievable if scoring 100% on the target component (with current scored marks). */
  maxPossibleTotalPercent: number;
  /** Highest total % achievable if scoring 100% on both target AND any blank non-target components. */
  maxWithPendingTotalPercent: number;
}

export function calculateMarksProjection(
  components: readonly MarksComponent[],
  targetTotalPercent: number,
): MarksProjectionResult {
  const safeTarget = Number.isFinite(targetTotalPercent)
    ? Math.min(Math.max(0, targetTotalPercent), 100)
    : 0;
  const totalWeight = roundTo(
    components.reduce(
      (sum, c) => sum + (Number.isFinite(c.weight) ? Math.max(0, c.weight) : 0),
      0,
    ),
    2,
  );

  const targetComponent =
    components.find((c) => c.isTarget) ??
    (components.length > 0 ? components[components.length - 1] : null);

  if (!targetComponent) {
    return {
      status: "no_target",
      totalWeight,
      targetComponent: null,
      targetTotalPercent: safeTarget,
      earnedWeighted: 0,
      scoredWeight: 0,
      pendingOtherWeight: 0,
      neededWeighted: safeTarget,
      neededPercentInTarget: null,
      neededRawMarks: null,
      maxPossibleTotalPercent: 0,
      maxWithPendingTotalPercent: 0,
    };
  }

  let earnedWeighted = 0;
  let scoredWeight = 0;
  let pendingOtherWeight = 0;

  for (const c of components) {
    const weight = Number.isFinite(c.weight) ? Math.max(0, c.weight) : 0;
    if (c.id === targetComponent.id) continue;

    if (
      c.scoredMarks !== null &&
      c.scoredMarks !== undefined &&
      Number.isFinite(c.scoredMarks) &&
      c.maxMarks > 0
    ) {
      const ratio = Math.max(0, c.scoredMarks) / c.maxMarks;
      earnedWeighted += ratio * weight;
      scoredWeight += weight;
    } else {
      pendingOtherWeight += weight;
    }
  }

  const targetWeight = Number.isFinite(targetComponent.weight)
    ? Math.max(0, targetComponent.weight)
    : 0;
  const maxPossibleTotalPercent = roundTo(earnedWeighted + targetWeight, 2);
  const maxWithPendingTotalPercent = roundTo(
    earnedWeighted + pendingOtherWeight + targetWeight,
    2,
  );

  if (Math.abs(totalWeight - 100) > 0.01) {
    return {
      status: "invalid_weights",
      totalWeight,
      targetComponent,
      targetTotalPercent: roundTo(safeTarget, 2),
      earnedWeighted: roundTo(earnedWeighted, 2),
      scoredWeight: roundTo(scoredWeight, 2),
      pendingOtherWeight: roundTo(pendingOtherWeight, 2),
      neededWeighted: roundTo(Math.max(0, safeTarget - earnedWeighted), 2),
      neededPercentInTarget: null,
      neededRawMarks: null,
      maxPossibleTotalPercent,
      maxWithPendingTotalPercent,
    };
  }

  const rawNeededWeighted = safeTarget - earnedWeighted;
  const EPS = 1e-9;

  if (rawNeededWeighted <= EPS) {
    return {
      status: "achieved",
      totalWeight,
      targetComponent,
      targetTotalPercent: roundTo(safeTarget, 2),
      earnedWeighted: roundTo(earnedWeighted, 2),
      scoredWeight: roundTo(scoredWeight, 2),
      pendingOtherWeight: roundTo(pendingOtherWeight, 2),
      neededWeighted: 0,
      neededPercentInTarget: 0,
      neededRawMarks: 0,
      maxPossibleTotalPercent,
      maxWithPendingTotalPercent,
    };
  }

  if (targetWeight <= EPS) {
    return {
      status: "impossible",
      totalWeight,
      targetComponent,
      targetTotalPercent: roundTo(safeTarget, 2),
      earnedWeighted: roundTo(earnedWeighted, 2),
      scoredWeight: roundTo(scoredWeight, 2),
      pendingOtherWeight: roundTo(pendingOtherWeight, 2),
      neededWeighted: roundTo(rawNeededWeighted, 2),
      neededPercentInTarget: null,
      neededRawMarks: null,
      maxPossibleTotalPercent,
      maxWithPendingTotalPercent,
    };
  }

  const neededPercentInTarget = (rawNeededWeighted / targetWeight) * 100;
  const neededRawMarks =
    targetComponent.maxMarks > 0
      ? (neededPercentInTarget / 100) * targetComponent.maxMarks
      : null;

  const status: MarksProjectionStatus =
    rawNeededWeighted > targetWeight + EPS ? "impossible" : "achievable";

  return {
    status,
    totalWeight,
    targetComponent,
    targetTotalPercent: roundTo(safeTarget, 2),
    earnedWeighted: roundTo(earnedWeighted, 2),
    scoredWeight: roundTo(scoredWeight, 2),
    pendingOtherWeight: roundTo(pendingOtherWeight, 2),
    neededWeighted: roundTo(rawNeededWeighted, 2),
    neededPercentInTarget: roundTo(neededPercentInTarget, 2),
    neededRawMarks: neededRawMarks !== null ? roundTo(neededRawMarks, 2) : null,
    maxPossibleTotalPercent,
    maxWithPendingTotalPercent,
  };
}

// ── 3. Smart Free-Slot Day Planner ───────────────────────────────────────────

export interface TimeInterval {
  startMinutes: number;
  endMinutes: number;
  startTime: string;
  endTime: string;
}

export interface BusySlot extends TimeInterval {
  subjectId: string;
  kind: "lecture" | "lab" | "tutorial";
}

export interface FreeSlot extends TimeInterval {
  /** Deterministic key for attaching personal tasks: `${day}-${startTime}-${endTime}`. */
  slotKey: string;
  durationMinutes: number;
  label: string;
}

export interface FreeSlotDetectionResult {
  day: number;
  busySlots: BusySlot[];
  freeSlots: FreeSlot[];
  totalFreeMinutes: number;
  totalBusyMinutes: number;
}

export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time || typeof time !== "string") return null;
  const match = time.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes > 0) return null;
  return hours * 60 + minutes;
}

export function minutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatMinutes12h(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMinutes)));
  const h24 = Math.floor(clamped / 60) % 24;
  const m = clamped % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function formatDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  if (hrs > 0 && mins > 0) return `${hrs} hr ${mins} min`;
  if (hrs > 0) return `${hrs} hr`;
  return `${mins} min`;
}

export function mergeIntervals<T extends { startMinutes: number; endMinutes: number }>(
  intervals: readonly T[],
): Array<{ startMinutes: number; endMinutes: number }> {
  const valid = intervals
    .filter((i) => i.endMinutes > i.startMinutes)
    .sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes);

  const merged: Array<{ startMinutes: number; endMinutes: number }> = [];
  for (const item of valid) {
    const last = merged[merged.length - 1];
    if (last && item.startMinutes <= last.endMinutes) {
      last.endMinutes = Math.max(last.endMinutes, item.endMinutes);
    } else {
      merged.push({ startMinutes: item.startMinutes, endMinutes: item.endMinutes });
    }
  }
  return merged;
}

export interface DetectFreeSlotsParams {
  /** Weekday index: 0 = Monday ... 4 = Friday. */
  day: number;
  timetable: readonly TimetableSlot[];
  labTimetable?: readonly TimetableSlot[];
  tutorialTimetable?: readonly TimetableSlot[];
  lectureSlots?: readonly LectureSlotTime[];
  /** Start of day window in HH:mm (default "08:00"). */
  dayStart?: string;
  /** End of day window in HH:mm (default "18:00"). */
  dayEnd?: string;
  /** Minimum gap length in minutes to surface as a free slot (default 30). */
  minGapMinutes?: number;
}

export function detectFreeSlots({
  day,
  timetable,
  labTimetable = [],
  tutorialTimetable = [],
  lectureSlots = DEFAULT_FALLBACK_LECTURE_SLOTS,
  dayStart = "08:00",
  dayEnd = "18:00",
  minGapMinutes = 30,
}: DetectFreeSlotsParams): FreeSlotDetectionResult {
  const windowStart = parseTimeToMinutes(dayStart) ?? 8 * 60;
  const windowEnd = parseTimeToMinutes(dayEnd) ?? 18 * 60;
  const safeMinGap = Math.max(1, Math.round(minGapMinutes));

  if (windowEnd <= windowStart) {
    return {
      day,
      busySlots: [],
      freeSlots: [],
      totalFreeMinutes: 0,
      totalBusyMinutes: 0,
    };
  }

  const slotLookup = new Map<number, LectureSlotTime>();
  for (const ls of lectureSlots) {
    slotLookup.set(ls.index, ls);
  }

  const busyRaw: BusySlot[] = [];

  const pushInterval = (
    startStr: string | null | undefined,
    endStr: string | null | undefined,
    subjectId: string,
    kind: BusySlot["kind"],
  ) => {
    const start = parseTimeToMinutes(startStr);
    const end = parseTimeToMinutes(endStr);
    if (start === null || end === null || end <= start) return;
    busyRaw.push({
      startMinutes: start,
      endMinutes: end,
      startTime: minutesToHHmm(start),
      endTime: minutesToHHmm(end),
      subjectId,
      kind,
    });
  };

  for (const slot of timetable) {
    if (slot.day !== day || !slot.subjectId) continue;
    if (slot.startTime && slot.endTime) {
      pushInterval(slot.startTime, slot.endTime, slot.subjectId, "lecture");
    } else if (slot.timeSlot !== null && slot.timeSlot !== undefined) {
      const def = slotLookup.get(slot.timeSlot);
      if (def) {
        pushInterval(def.startTime, def.endTime, slot.subjectId, "lecture");
      }
    }
  }

  for (const slot of labTimetable) {
    if (slot.day !== day || !slot.subjectId) continue;
    pushInterval(slot.startTime, slot.endTime, slot.subjectId, "lab");
  }

  for (const slot of tutorialTimetable) {
    if (slot.day !== day || !slot.subjectId) continue;
    pushInterval(slot.startTime, slot.endTime, slot.subjectId, "tutorial");
  }

  busyRaw.sort(
    (a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes,
  );

  // Clip busy intervals to the day window before merging for free-gap calculation
  const clipped = busyRaw
    .map((b) => ({
      startMinutes: Math.max(windowStart, b.startMinutes),
      endMinutes: Math.min(windowEnd, b.endMinutes),
    }))
    .filter((b) => b.endMinutes > b.startMinutes);

  const mergedBusy = mergeIntervals(clipped);
  const totalBusyMinutes = mergedBusy.reduce(
    (sum, b) => sum + (b.endMinutes - b.startMinutes),
    0,
  );

  const freeSlots: FreeSlot[] = [];
  let cursor = windowStart;

  const pushFreeGap = (start: number, end: number) => {
    const duration = end - start;
    if (duration < safeMinGap) return;
    const startTime = minutesToHHmm(start);
    const endTime = minutesToHHmm(end);
    freeSlots.push({
      slotKey: `${day}-${startTime}-${endTime}`,
      startMinutes: start,
      endMinutes: end,
      startTime,
      endTime,
      durationMinutes: duration,
      label: `${formatMinutes12h(start)} – ${formatMinutes12h(end)}`,
    });
  };

  for (const block of mergedBusy) {
    if (block.startMinutes > cursor) {
      pushFreeGap(cursor, block.startMinutes);
    }
    cursor = Math.max(cursor, block.endMinutes);
  }
  if (cursor < windowEnd) {
    pushFreeGap(cursor, windowEnd);
  }

  const totalFreeMinutes = freeSlots.reduce((sum, f) => sum + f.durationMinutes, 0);

  return {
    day,
    busySlots: busyRaw,
    freeSlots,
    totalFreeMinutes,
    totalBusyMinutes,
  };
}

// ── Offline localStorage Persistence ─────────────────────────────────────────

export interface FreeSlotTask {
  id: string;
  day: number;
  slotKey: string;
  title: string;
  done: boolean;
  createdAt: string;
}

export interface SubjectMarksState {
  components: MarksComponent[];
  targetPercent: number;
  /** Optional selected grade code from GRADE_SCALE (null = custom %). */
  targetGradeCode: string | null;
}

export interface SpiPlannerState {
  mode: GoalPlannerMode;
  target: number;
  pastCredits: number;
  pastCpi: number;
  /** Subject ID → credits (supports 0 for audit). */
  creditsBySubject: Record<string, number>;
  /** Subject ID → locked grade code. */
  lockedGrades: Record<string, string>;
}

export interface FreeSlotsPlannerState {
  dayStart: string;
  dayEnd: string;
  minGapMinutes: number;
  tasks: FreeSlotTask[];
}

export interface AcademicPlannerState {
  version: 1;
  spi: SpiPlannerState;
  marksBySubject: Record<string, SubjectMarksState>;
  freeSlots: FreeSlotsPlannerState;
}

const STORAGE_PREFIX = "attendance_io:academic_planner:v1:";

export function emptyAcademicPlannerState(): AcademicPlannerState {
  return {
    version: 1,
    spi: {
      mode: "spi",
      target: 8.5,
      pastCredits: 0,
      pastCpi: 0,
      creditsBySubject: {},
      lockedGrades: {},
    },
    marksBySubject: {},
    freeSlots: {
      dayStart: "08:00",
      dayEnd: "18:00",
      minGapMinutes: 30,
      tasks: [],
    },
  };
}

export function plannerScopeKey(
  identity: { id?: string | null; rollNumber?: string | null; sid?: string | null } | null | undefined,
): string {
  const raw = identity?.id ?? identity?.rollNumber ?? identity?.sid ?? "local";
  return String(raw).trim().toLowerCase() || "local";
}

function storageKeyFor(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey}`;
}

function sanitizeMarksComponent(raw: unknown): MarksComponent | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.id !== "string" || !c.id.trim()) return null;
  if (typeof c.name !== "string") return null;
  const weight = Number(c.weight);
  const maxMarks = Number(c.maxMarks);
  const scoredRaw =
    c.scoredMarks === null || c.scoredMarks === undefined || c.scoredMarks === ""
      ? null
      : Number(c.scoredMarks);
  return {
    id: c.id.slice(0, 64),
    name: c.name.slice(0, 60),
    weight: Number.isFinite(weight) && weight >= 0 && weight <= 100 ? weight : 0,
    maxMarks: Number.isFinite(maxMarks) && maxMarks > 0 ? maxMarks : 100,
    scoredMarks:
      scoredRaw !== null && Number.isFinite(scoredRaw) && scoredRaw >= 0
        ? scoredRaw
        : null,
    isTarget: Boolean(c.isTarget),
  };
}

function sanitizeState(raw: unknown): AcademicPlannerState {
  const fallback = emptyAcademicPlannerState();
  if (!raw || typeof raw !== "object") return fallback;
  const obj = raw as Record<string, unknown>;

  // SPI state
  const spiRaw = (obj.spi && typeof obj.spi === "object"
    ? obj.spi
    : {}) as Record<string, unknown>;
  const mode: GoalPlannerMode = spiRaw.mode === "cpi" ? "cpi" : "spi";
  const maxPts = maxGradePoints(GRADE_SCALE);
  const targetNum = Number(spiRaw.target);
  const target =
    Number.isFinite(targetNum) && targetNum >= 0 && targetNum <= maxPts
      ? roundTo(targetNum, 2)
      : fallback.spi.target;
  const pastCreditsNum = Number(spiRaw.pastCredits);
  const pastCredits =
    Number.isFinite(pastCreditsNum) && pastCreditsNum >= 0
      ? roundTo(pastCreditsNum, 2)
      : 0;
  const pastCpiNum = Number(spiRaw.pastCpi);
  const pastCpi =
    Number.isFinite(pastCpiNum) && pastCpiNum >= 0 && pastCpiNum <= maxPts
      ? roundTo(pastCpiNum, 2)
      : 0;

  const creditsBySubject: Record<string, number> = {};
  if (spiRaw.creditsBySubject && typeof spiRaw.creditsBySubject === "object") {
    for (const [k, v] of Object.entries(spiRaw.creditsBySubject as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0 && n <= 20) {
        creditsBySubject[k] = roundTo(n, 1);
      }
    }
  }

  const lockedGrades: Record<string, string> = {};
  if (spiRaw.lockedGrades && typeof spiRaw.lockedGrades === "object") {
    for (const [k, v] of Object.entries(spiRaw.lockedGrades as Record<string, unknown>)) {
      if (typeof v === "string" && findGradeByCode(v, GRADE_SCALE)) {
        lockedGrades[k] = v;
      }
    }
  }

  // Marks state
  const marksBySubject: Record<string, SubjectMarksState> = {};
  if (obj.marksBySubject && typeof obj.marksBySubject === "object") {
    for (const [subjectId, entry] of Object.entries(
      obj.marksBySubject as Record<string, unknown>,
    )) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const components = Array.isArray(e.components)
        ? e.components
            .map(sanitizeMarksComponent)
            .filter((c): c is MarksComponent => c !== null)
        : [];
      const tPct = Number(e.targetPercent);
      const targetPercent =
        Number.isFinite(tPct) && tPct >= 0 && tPct <= 100 ? roundTo(tPct, 2) : 80;
      const targetGradeCode =
        typeof e.targetGradeCode === "string" &&
        findGradeByCode(e.targetGradeCode, GRADE_SCALE)
          ? e.targetGradeCode
          : null;
      if (components.length > 0) {
        marksBySubject[subjectId] = { components, targetPercent, targetGradeCode };
      }
    }
  }

  // Free slots state
  const fsRaw = (obj.freeSlots && typeof obj.freeSlots === "object"
    ? obj.freeSlots
    : {}) as Record<string, unknown>;
  const dayStart =
    typeof fsRaw.dayStart === "string" && parseTimeToMinutes(fsRaw.dayStart) !== null
      ? fsRaw.dayStart.slice(0, 5)
      : fallback.freeSlots.dayStart;
  const dayEnd =
    typeof fsRaw.dayEnd === "string" && parseTimeToMinutes(fsRaw.dayEnd) !== null
      ? fsRaw.dayEnd.slice(0, 5)
      : fallback.freeSlots.dayEnd;
  const minGapNum = Number(fsRaw.minGapMinutes);
  const minGapMinutes =
    Number.isFinite(minGapNum) && minGapNum >= 10 && minGapNum <= 240
      ? Math.round(minGapNum)
      : fallback.freeSlots.minGapMinutes;

  const tasks: FreeSlotTask[] = [];
  if (Array.isArray(fsRaw.tasks)) {
    for (const item of fsRaw.tasks) {
      if (!item || typeof item !== "object") continue;
      const t = item as Record<string, unknown>;
      if (
        typeof t.id !== "string" ||
        typeof t.slotKey !== "string" ||
        typeof t.title !== "string" ||
        !t.title.trim()
      ) {
        continue;
      }
      const day = Number(t.day);
      if (!Number.isInteger(day) || day < 0 || day > 4) continue;
      tasks.push({
        id: t.id.slice(0, 64),
        day,
        slotKey: t.slotKey.slice(0, 32),
        title: t.title.trim().slice(0, 140),
        done: Boolean(t.done),
        createdAt:
          typeof t.createdAt === "string" ? t.createdAt : new Date().toISOString(),
      });
    }
  }

  return {
    version: 1,
    spi: {
      mode,
      target,
      pastCredits,
      pastCpi,
      creditsBySubject,
      lockedGrades,
    },
    marksBySubject,
    freeSlots: {
      dayStart,
      dayEnd,
      minGapMinutes,
      tasks,
    },
  };
}

function getSafeStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadAcademicPlannerState(scopeKey: string): AcademicPlannerState {
  const ls = getSafeStorage();
  if (!ls) return emptyAcademicPlannerState();
  try {
    const raw = ls.getItem(storageKeyFor(scopeKey));
    if (!raw) return emptyAcademicPlannerState();
    return sanitizeState(JSON.parse(raw));
  } catch {
    return emptyAcademicPlannerState();
  }
}

export function saveAcademicPlannerState(
  scopeKey: string,
  state: AcademicPlannerState,
): void {
  const ls = getSafeStorage();
  if (!ls) return;
  try {
    ls.setItem(storageKeyFor(scopeKey), JSON.stringify(state));
  } catch {
    // Ignore quota or privacy-mode storage errors
  }
}

export function clearAcademicPlannerState(scopeKey: string): void {
  const ls = getSafeStorage();
  if (!ls) return;
  try {
    ls.removeItem(storageKeyFor(scopeKey));
  } catch {
    // Ignore
  }
}
