import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_MARKS_COMPONENTS,
  GRADE_SCALE,
  calculateCpi,
  calculateMarksProjection,
  calculateSpi,
  clearAcademicPlannerState,
  detectFreeSlots,
  emptyAcademicPlannerState,
  formatDuration,
  formatMinutes12h,
  loadAcademicPlannerState,
  mergeIntervals,
  planTargetGrades,
  plannerScopeKey,
  saveAcademicPlannerState,
  type PlannerSubjectInput,
} from "./academicPlanner";

const sampleSubjects: PlannerSubjectInput[] = [
  { id: "s1", code: "CS301", name: "Data Structures", credits: 4 },
  { id: "s2", code: "CS302", name: "Database Systems", credits: 3 },
  { id: "s3", code: "CS303", name: "Operating Systems", credits: 3 },
  { id: "s4", code: "HM101", name: "Ethics (Audit)", credits: 0 },
];

describe("academicPlanner SPI / CPI calculations", () => {
  it("computes weighted SPI and ignores 0-credit audit courses", () => {
    const res = calculateSpi([
      { ...sampleSubjects[0], gradeCode: "AA" }, // 4 * 10 = 40
      { ...sampleSubjects[1], gradeCode: "AB" }, // 3 * 9 = 27
      { ...sampleSubjects[2], gradeCode: "BB" }, // 3 * 8 = 24
      { ...sampleSubjects[3], gradeCode: "F" }, // 0 credit — ignored
    ]);
    expect(res.totalCredits).toBe(10);
    expect(res.totalWeightedPoints).toBe(91);
    expect(res.spi).toBe(9.1);
  });

  it("returns null SPI when all subjects are 0-credit audit", () => {
    const res = calculateSpi([{ ...sampleSubjects[3], gradeCode: "AA" }]);
    expect(res.totalCredits).toBe(0);
    expect(res.spi).toBeNull();
  });

  it("computes combined CPI with past credits and current semester", () => {
    const res = calculateCpi(60, 8.0, [
      { ...sampleSubjects[0], gradeCode: "AB" }, // 4 * 9 = 36
      { ...sampleSubjects[1], gradeCode: "AB" }, // 3 * 9 = 27
      { ...sampleSubjects[2], gradeCode: "AB" }, // 3 * 9 = 27
    ]);
    // (60*8 + 90) / 70 = 570 / 70 = 8.1428...
    expect(res.totalCredits).toBe(70);
    expect(res.semesterSpi).toBe(9);
    expect(res.cpi).toBe(8.14);
  });

  it("supports a custom configurable grade scale", () => {
    const customScale = [
      { code: "A+", points: 4, minPercent: 90 },
      { code: "A", points: 3, minPercent: 80 },
      { code: "B", points: 2, minPercent: 70 },
      { code: "F", points: 0, minPercent: 0 },
    ];
    const plan = planTargetGrades({
      mode: "spi",
      target: 3.5,
      subjects: [
        { id: "a", code: "C1", name: "Course 1", credits: 3 },
        { id: "b", code: "C2", name: "Course 2", credits: 3 },
      ],
      scale: customScale,
    });
    expect(plan.achievable).toBe(true);
    expect(plan.projectedSpi).toBe(3.5);
    expect(plan.grades.map((g) => g.grade?.code).sort()).toEqual(["A", "A+"]);
  });
});

describe("academicPlanner target grade planner", () => {
  it("distributes balanced grades to meet target SPI and marks 0-credit courses as audit", () => {
    const plan = planTargetGrades({
      mode: "spi",
      target: 8.6,
      subjects: sampleSubjects,
    });
    expect(plan.achievable).toBe(true);
    expect(plan.alreadyAchieved).toBe(false);
    expect(plan.projectedSpi).not.toBeNull();
    expect(plan.projectedSpi!).toBeGreaterThanOrEqual(8.6);

    const audit = plan.grades.find((g) => g.subjectId === "s4");
    expect(audit?.status).toBe("audit");
    expect(audit?.grade).toBeNull();

    // Should be balanced around 8–9, not 10/10/4
    const points = plan.grades
      .filter((g) => g.grade !== null)
      .map((g) => g.grade!.points);
    expect(Math.max(...points) - Math.min(...points)).toBeLessThanOrEqual(1);
  });

  it("respects locked grades and redistributes remaining unlocked subjects", () => {
    const plan = planTargetGrades({
      mode: "spi",
      target: 8.5,
      subjects: sampleSubjects,
      lockedGrades: { s1: "CC" }, // 4 credits * 6 = 24 fixed; need 85 total -> 61 from 6 credits -> impossible (max 60)
    });
    expect(plan.achievable).toBe(false);
    expect(plan.grades.find((g) => g.subjectId === "s1")?.status).toBe("locked");
    expect(plan.grades.find((g) => g.subjectId === "s1")?.grade?.code).toBe("CC");
    expect(plan.maxAchievableSpi).toBe(8.4);
    expect(plan.shortfall).toBe(0.1);

    // Now lock s1 at AB (9): 4*9=36; need 85 -> 49 from 6 credits (achievable: 9*3 + 8*3 = 51 -> 8.7)
    const achievable = planTargetGrades({
      mode: "spi",
      target: 8.5,
      subjects: sampleSubjects,
      lockedGrades: { s1: "AB" },
    });
    expect(achievable.achievable).toBe(true);
    expect(achievable.projectedSpi!).toBeGreaterThanOrEqual(8.5);
    expect(achievable.grades.find((g) => g.subjectId === "s1")?.grade?.code).toBe("AB");
  });

  it("handles CPI mode with past credits and reports max achievable CPI when impossible", () => {
    const plan = planTargetGrades({
      mode: "cpi",
      target: 9.0,
      pastCredits: 50,
      pastCpi: 8.0,
      subjects: sampleSubjects, // 10 graded credits
    });
    // Max points = 50*8 + 10*10 = 500 -> max CPI = 500 / 60 = 8.33
    expect(plan.achievable).toBe(false);
    expect(plan.maxAchievableCpi).toBe(8.33);
    expect(plan.maxAchievableSpi).toBe(10);
    expect(plan.shortfall).toBe(0.67);
    expect(
      plan.grades
        .filter((g) => g.status === "planned")
        .every((g) => g.grade?.code === "AA"),
    ).toBe(true);
  });

  it("handles already-achieved target in CPI mode", () => {
    const plan = planTargetGrades({
      mode: "cpi",
      target: 7.0,
      pastCredits: 80,
      pastCpi: 8.5,
      subjects: sampleSubjects, // 10 credits -> even all Fs = 680/90 = 7.56
    });
    expect(plan.achievable).toBe(true);
    expect(plan.alreadyAchieved).toBe(true);
    expect(plan.projectedCpi).toBe(7.56);
  });

  it("handles no graded subjects gracefully", () => {
    const plan = planTargetGrades({
      mode: "spi",
      target: 8.0,
      subjects: [{ id: "a", code: "AU1", name: "Audit", credits: 0 }],
    });
    expect(plan.noGradedSubjects).toBe(true);
    expect(plan.achievable).toBe(false);
    expect(plan.projectedSpi).toBeNull();
  });

  it("respects exact boundary when all unlocked grades are locked and hit target", () => {
    const plan = planTargetGrades({
      mode: "spi",
      target: 9.0,
      subjects: [
        { id: "a", code: "C1", name: "C1", credits: 3 },
        { id: "b", code: "C2", name: "C2", credits: 3 },
      ],
      lockedGrades: { a: "AA", b: "BB" }, // (30+24)/6 = 9.0
    });
    expect(plan.achievable).toBe(true);
    expect(plan.projectedSpi).toBe(9);
    expect(plan.unlockedCredits).toBe(0);
  });
});

describe("academicPlanner marks & end-sem calculator", () => {
  it("computes exact End-Sem marks needed for target total percent", () => {
    const components = [
      { id: "quiz", name: "Quiz", weight: 15, maxMarks: 30, scoredMarks: 24 }, // 12%
      { id: "lab", name: "Lab", weight: 20, maxMarks: 50, scoredMarks: 40 }, // 16%
      { id: "insem", name: "In-Sem", weight: 25, maxMarks: 50, scoredMarks: 36 }, // 18%
      { id: "endsem", name: "End-Sem", weight: 40, maxMarks: 100, scoredMarks: null, isTarget: true },
    ];
    // Earned so far = 12 + 16 + 18 = 46%. Target = 80% -> need 34% / 40% = 85% = 85/100.
    const res = calculateMarksProjection(components, 80);
    expect(res.status).toBe("achievable");
    expect(res.earnedWeighted).toBe(46);
    expect(res.neededWeighted).toBe(34);
    expect(res.neededPercentInTarget).toBe(85);
    expect(res.neededRawMarks).toBe(85);
    expect(res.maxPossibleTotalPercent).toBe(86);
  });

  it("converts required percentage to non-100 End-Sem max marks", () => {
    const components = [
      { id: "insem", name: "In-Sem", weight: 50, maxMarks: 50, scoredMarks: 40 }, // 40%
      { id: "endsem", name: "End-Sem", weight: 50, maxMarks: 60, scoredMarks: null, isTarget: true },
    ];
    // Target 75% -> need 35% of 50% = 70% of 60 = 42 marks.
    const res = calculateMarksProjection(components, 75);
    expect(res.status).toBe("achievable");
    expect(res.neededPercentInTarget).toBe(70);
    expect(res.neededRawMarks).toBe(42);
  });

  it("detects impossible target and reports max possible total", () => {
    const components = [
      { id: "insem", name: "In-Sem", weight: 60, maxMarks: 60, scoredMarks: 24 }, // 24%
      { id: "endsem", name: "End-Sem", weight: 40, maxMarks: 100, scoredMarks: null, isTarget: true },
    ];
    // Max possible = 24 + 40 = 64%
    const res = calculateMarksProjection(components, 80);
    expect(res.status).toBe("impossible");
    expect(res.maxPossibleTotalPercent).toBe(64);
    expect(res.neededRawMarks).toBe(140);
  });

  it("detects already achieved target", () => {
    const components = [
      { id: "insem", name: "In-Sem", weight: 60, maxMarks: 60, scoredMarks: 50 }, // 50%
      { id: "endsem", name: "End-Sem", weight: 40, maxMarks: 100, scoredMarks: null, isTarget: true },
    ];
    const res = calculateMarksProjection(components, 45);
    expect(res.status).toBe("achieved");
    expect(res.neededRawMarks).toBe(0);
    expect(res.neededPercentInTarget).toBe(0);
  });

  it("flags invalid weights when component weights do not sum to 100", () => {
    const components = DEFAULT_MARKS_COMPONENTS.map((c) =>
      c.id === "quiz" ? { ...c, weight: 25 } : c,
    );
    const res = calculateMarksProjection(components, 80);
    expect(res.status).toBe("invalid_weights");
    expect(res.totalWeight).toBe(110);
  });

  it("tracks pending non-target weights accurately", () => {
    const components = [
      { id: "quiz", name: "Quiz", weight: 20, maxMarks: 20, scoredMarks: null },
      { id: "insem", name: "In-Sem", weight: 40, maxMarks: 40, scoredMarks: 30 }, // 30%
      { id: "endsem", name: "End-Sem", weight: 40, maxMarks: 100, scoredMarks: null, isTarget: true },
    ];
    const res = calculateMarksProjection(components, 70);
    expect(res.pendingOtherWeight).toBe(20);
    expect(res.maxPossibleTotalPercent).toBe(70);
    expect(res.maxWithPendingTotalPercent).toBe(90);
    expect(res.status).toBe("achievable");
    expect(res.neededRawMarks).toBe(100);
  });
});

describe("academicPlanner free-slot detection", () => {
  it("formats times and durations cleanly", () => {
    expect(formatMinutes12h(8 * 60)).toBe("8:00 AM");
    expect(formatMinutes12h(12 * 60)).toBe("12:00 PM");
    expect(formatMinutes12h(13 * 60 + 30)).toBe("1:30 PM");
    expect(formatMinutes12h(0)).toBe("12:00 AM");
    expect(formatDuration(120)).toBe("2 hr");
    expect(formatDuration(90)).toBe("1 hr 30 min");
    expect(formatDuration(45)).toBe("45 min");
  });

  it("merges overlapping intervals cleanly", () => {
    const merged = mergeIntervals([
      { startMinutes: 600, endMinutes: 660 },
      { startMinutes: 630, endMinutes: 720 },
      { startMinutes: 720, endMinutes: 780 },
      { startMinutes: 900, endMinutes: 960 },
    ]);
    expect(merged).toEqual([
      { startMinutes: 600, endMinutes: 780 },
      { startMinutes: 900, endMinutes: 960 },
    ]);
  });

  it("detects free gaps across standard lectures, custom slots, labs, and tutorials", () => {
    const result = detectFreeSlots({
      day: 0,
      timetable: [
        { day: 0, timeSlot: 0, subjectId: "s1" }, // 08:00 - 08:50
        { day: 0, timeSlot: 1, subjectId: "s2" }, // 09:00 - 09:50
        { day: 0, timeSlot: 2, subjectId: null }, // empty slot ignored
        { day: 0, timeSlot: null, subjectId: "s3", startTime: "13:00", endTime: "14:00" },
        // Other day ignored
        { day: 1, timeSlot: 3, subjectId: "s1" },
      ],
      labTimetable: [
        { day: 0, timeSlot: null, subjectId: "s1", startTime: "13:30", endTime: "15:30" },
      ],
      tutorialTimetable: [
        { day: 0, timeSlot: null, subjectId: "s2", startTime: "16:30", endTime: "17:30" },
      ],
      lectureSlots: [
        { index: 0, startTime: "08:00", endTime: "08:50" },
        { index: 1, startTime: "09:00", endTime: "09:50" },
        { index: 2, startTime: "10:00", endTime: "10:50" },
      ],
      dayStart: "08:00",
      dayEnd: "18:00",
      minGapMinutes: 30,
    });

    // Gaps:
    // 08:50-09:00 (10m) filtered out (<30m)
    // 09:50-13:00 (190m)
    // 15:30-16:30 (60m)
    // 17:30-18:00 (30m)
    expect(result.freeSlots.map((g) => g.slotKey)).toEqual([
      "0-09:50-13:00",
      "0-15:30-16:30",
      "0-17:30-18:00",
    ]);
    expect(result.freeSlots[0].label).toBe("9:50 AM – 1:00 PM");
    expect(result.freeSlots[0].durationMinutes).toBe(190);
    expect(result.totalFreeMinutes).toBe(280);
  });

  it("returns the entire day window when a day has no classes", () => {
    const result = detectFreeSlots({
      day: 2,
      timetable: [],
      dayStart: "09:00",
      dayEnd: "17:00",
      minGapMinutes: 30,
    });
    expect(result.freeSlots).toHaveLength(1);
    expect(result.freeSlots[0].label).toBe("9:00 AM – 5:00 PM");
    expect(result.freeSlots[0].durationMinutes).toBe(480);
  });
});

describe("academicPlanner localStorage persistence", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists and scopes SPI, Marks, and Free-Slot tasks per student", () => {
    const scopeA = plannerScopeKey({ id: "u1" });
    const scopeB = plannerScopeKey({ id: "u2" });

    const state = emptyAcademicPlannerState();
    state.spi = {
      mode: "cpi",
      target: 8.75,
      pastCredits: 40,
      pastCpi: 8.2,
      creditsBySubject: { s1: 4, s4: 0 },
      lockedGrades: { s1: "AA" },
    };
    state.marksBySubject = {
      s1: {
        components: [...DEFAULT_MARKS_COMPONENTS],
        targetPercent: 90,
        targetGradeCode: "AA",
      },
    };
    state.freeSlots.tasks = [
      {
        id: "t1",
        day: 0,
        slotKey: "0-11:00-13:00",
        title: "Finish OS lab sheet",
        done: false,
        createdAt: "2027-01-02T00:00:00.000Z",
      },
    ];

    saveAcademicPlannerState(scopeA, state);

    const loadedA = loadAcademicPlannerState(scopeA);
    expect(loadedA.spi.mode).toBe("cpi");
    expect(loadedA.spi.creditsBySubject.s4).toBe(0);
    expect(loadedA.spi.lockedGrades.s1).toBe("AA");
    expect(loadedA.marksBySubject.s1.targetGradeCode).toBe("AA");
    expect(loadedA.freeSlots.tasks).toHaveLength(1);
    expect(loadedA.freeSlots.tasks[0].title).toBe("Finish OS lab sheet");

    expect(loadAcademicPlannerState(scopeB)).toEqual(emptyAcademicPlannerState());

    clearAcademicPlannerState(scopeA);
    expect(loadAcademicPlannerState(scopeA)).toEqual(emptyAcademicPlannerState());
  });

  it("recovers safely from corrupted JSON and drops invalid grade codes", () => {
    window.localStorage.setItem(
      "attendance_io:academic_planner:v1:broken",
      "{bad-json",
    );
    expect(loadAcademicPlannerState("broken")).toEqual(emptyAcademicPlannerState());

    window.localStorage.setItem(
      "attendance_io:academic_planner:v1:partial",
      JSON.stringify({
        spi: { mode: "cpi", target: 99, lockedGrades: { s1: "ZZ", s2: "AB" } },
        freeSlots: { tasks: [{ id: "bad", title: "   " }] },
      }),
    );
    const loaded = loadAcademicPlannerState("partial");
    expect(loaded.spi.target).toBe(emptyAcademicPlannerState().spi.target);
    expect(loaded.spi.lockedGrades).toEqual({ s2: "AB" });
    expect(loaded.freeSlots.tasks).toEqual([]);
    expect(GRADE_SCALE[0].points).toBe(10);
  });
});
