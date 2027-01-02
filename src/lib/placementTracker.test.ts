import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyTrackerState,
  evaluateCardEligibility,
  evaluateCompanyEligibility,
  evaluateDriveEligibility,
  findStudentMatchesInCompany,
  formatCpiDelta,
  isStudentSelectedInCard,
  localPlacementTrackerStorage,
  matchesProgrammeList,
  trackerScopeKey,
  type EligibilityProfile,
} from "./placementTracker";

const btech = (cpi: number, activeBacklogs = 0): EligibilityProfile => ({
  cpi,
  programme: "B.Tech",
  branch: "ICT",
  activeBacklogs,
  updatedAt: "2026-09-01T00:00:00.000Z",
});

const mtech = (cpi: number, activeBacklogs = 0): EligibilityProfile => ({
  cpi,
  programme: "M.Tech",
  activeBacklogs,
  updatedAt: "2026-09-01T00:00:00.000Z",
});

describe("placementTracker eligibility", () => {
  it("formats CPI deltas cleanly to 2 decimal places", () => {
    expect(formatCpiDelta(0.2)).toBe("+0.20");
    expect(formatCpiDelta(1.05)).toBe("+1.05");
    expect(formatCpiDelta(0.001)).toBe("+0.01");
  });

  it("evaluates card eligibility for eligible, boundary, need_cpi, missing cutoff, and branch mismatch", () => {
    expect(
      evaluateCardEligibility(btech(8.1), { minCpi: 7.5, programmes: ["B.Tech"] }),
    ).toMatchObject({ kind: "eligible", label: "Eligible", cutoff: 7.5 });

    // Exact boundary
    expect(
      evaluateCardEligibility(btech(7.5), { minCpi: 7.5, programmes: ["B.Tech"] }),
    ).toMatchObject({ kind: "eligible", label: "Eligible" });

    // Floating-point edge: 7.0 - 6.8 should be exactly +0.20, not +0.20000000000000018
    expect(
      evaluateCardEligibility(btech(6.8), { minCpi: 7.0, programmes: ["B.Tech"] }),
    ).toMatchObject({
      kind: "need_cpi",
      label: "Need +0.20 CPI",
      cpiDelta: 0.2,
      cutoff: 7.0,
    });

    // Missing cutoff
    expect(
      evaluateCardEligibility(btech(6.5), { minCpi: null, programmes: ["B.Tech"] }),
    ).toMatchObject({
      kind: "unknown_cutoff",
      label: "Cutoff not listed",
      cutoff: null,
    });

    // Empty programmes list does not falsely block
    expect(
      evaluateCardEligibility(btech(7.2), { minCpi: 7.0, programmes: [] }),
    ).toMatchObject({ kind: "eligible", label: "Eligible" });

    // Programme mismatch
    expect(
      evaluateCardEligibility(btech(9.0), { minCpi: 7.0, programmes: ["M.Tech"] }),
    ).toMatchObject({ kind: "not_eligible", label: "Not Eligible" });
  });

  it("handles active backlogs with unverified note or explicit limit", () => {
    const withBacklog = evaluateCardEligibility(btech(8.0, 1), {
      minCpi: 7.0,
      programmes: ["B.Tech"],
    });
    expect(withBacklog.kind).toBe("eligible");
    expect(withBacklog.backlogUnverified).toBe(true);

    const blocked = evaluateCardEligibility(
      btech(8.5, 1),
      { minCpi: 7.0, programmes: ["B.Tech"] },
      0,
    );
    expect(blocked.kind).toBe("not_eligible");
    expect(blocked.detail).toContain("0 active backlogs");
  });

  it("evaluates UG vs PG cutoffs separately on drives", () => {
    const drive = {
      eventId: 101,
      title: "SDE Drive",
      ugCpi: 7.5,
      pgCpi: 8.2,
      openFor: ["BTECH", "MTECH"],
      openForLabels: ["B.Tech", "M.Tech"],
    };

    expect(evaluateDriveEligibility(btech(7.6), drive)).toMatchObject({
      kind: "eligible",
      cutoff: 7.5,
    });
    expect(evaluateDriveEligibility(mtech(7.6), drive)).toMatchObject({
      kind: "need_cpi",
      label: "Need +0.60 CPI",
      cutoff: 8.2,
    });
    expect(evaluateDriveEligibility(mtech(8.5), drive)).toMatchObject({
      kind: "eligible",
      cutoff: 8.2,
    });
  });

  it("handles multi-drive companies with different CPI cutoffs", () => {
    const company = {
      minCpi: 6.5,
      programmes: ["B.Tech"],
      drives: [
        {
          eventId: 1,
          title: "Analyst",
          ugCpi: 6.5,
          pgCpi: null,
          openFor: ["BTECH"],
          openForLabels: ["B.Tech"],
        },
        {
          eventId: 2,
          title: "SDE",
          ugCpi: 8.0,
          pgCpi: null,
          openFor: ["BTECH"],
          openForLabels: ["B.Tech"],
        },
      ],
    };

    const mixed = evaluateCompanyEligibility(btech(7.2), company);
    expect(mixed.kind).toBe("eligible");
    expect(mixed.label).toBe("Eligible (1/2)");
    expect(mixed.eligibleDrivesCount).toBe(1);
    expect(mixed.totalDrivesCount).toBe(2);
    expect(mixed.drives[0].kind).toBe("eligible");
    expect(mixed.drives[1]).toMatchObject({
      kind: "need_cpi",
      label: "Need +0.80 CPI",
    });

    // Neither eligible -> picks closest gap (6.5 vs 6.0 = +0.50)
    const needBoth = evaluateCompanyEligibility(btech(6.0), company);
    expect(needBoth).toMatchObject({
      kind: "need_cpi",
      label: "Need +0.50 CPI",
      cpiDelta: 0.5,
      cutoff: 6.5,
    });
  });

  it("falls back to unknown_cutoff when a multi-drive company has unlisted cutoffs", () => {
    const res = evaluateCompanyEligibility(btech(7.0), {
      minCpi: null,
      programmes: ["B.Tech"],
      drives: [
        {
          eventId: 1,
          title: "Drive A",
          ugCpi: null,
          pgCpi: null,
          openFor: ["BTECH"],
          openForLabels: ["B.Tech"],
        },
        {
          eventId: 2,
          title: "Drive B",
          ugCpi: 8.0,
          pgCpi: null,
          openFor: ["BTECH"],
          openForLabels: ["B.Tech"],
        },
      ],
    });
    expect(res.kind).toBe("unknown_cutoff");
    expect(res.label).toBe("Cutoff not listed");
    expect(res.detail).toContain("+1.00 CPI");
  });

  it("falls back to company-level minCpi when there are no drives", () => {
    expect(
      evaluateCompanyEligibility(btech(7.0), {
        minCpi: 7.45,
        programmes: ["B.Tech"],
        drives: [],
      }),
    ).toMatchObject({ kind: "need_cpi", label: "Need +0.45 CPI" });
  });

  it("matches programme labels flexibly", () => {
    expect(matchesProgrammeList(btech(7), ["B.Tech ICT", "M.Tech"])).toBe(true);
    expect(matchesProgrammeList(btech(7), ["UG (All)"])).toBe(true);
    expect(matchesProgrammeList(btech(7), ["All programmes"])).toBe(true);
    expect(matchesProgrammeList(mtech(7), ["B.Tech"])).toBe(false);
    expect(matchesProgrammeList(mtech(7), ["M.Tech CS"])).toBe(true);
  });
});

describe("placementTracker roll-number matching", () => {
  it("detects selected student on card with case/whitespace normalization", () => {
    const card = {
      students: [{ id: "202301042", name: "Aarav" }],
    };
    expect(isStudentSelectedInCard(card, " 202301042 ")).toBe(true);
    expect(isStudentSelectedInCard(card, "202301999")).toBe(false);
    expect(isStudentSelectedInCard(card, null)).toBe(false);
    expect(isStudentSelectedInCard({ students: [] }, "202301042")).toBe(false);
  });

  it("detects selections and shortlists across rounds on full company", () => {
    const company = {
      selections: [
        {
          studentId: "202301042",
          name: "Aarav",
          kind: "Campus",
          role: "SDE",
          ctc: "20",
          ctcLpa: 20,
          stipend: null,
          offerType: "Job",
          announcedOn: "2026-09-10",
          programme: "B.Tech",
          notes: null,
        },
      ],
      shortlists: [
        {
          round: "Online Test",
          sharedOn: "2026-09-01",
          extended: false,
          waitlist: false,
          others: 0,
          students: [{ studentId: "202301042", name: "Aarav" }],
        },
        {
          round: "Interview",
          sharedOn: "2026-09-05",
          extended: false,
          waitlist: false,
          others: 0,
          students: [{ studentId: "202301042", name: "Aarav" }],
        },
      ],
    };

    expect(findStudentMatchesInCompany(company, "202301042")).toEqual({
      selected: true,
      selectedRoles: ["SDE"],
      shortlisted: true,
      shortlistRounds: ["Online Test", "Interview"],
    });

    expect(findStudentMatchesInCompany(company, "202301999")).toEqual({
      selected: false,
      selectedRoles: [],
      shortlisted: false,
      shortlistRounds: [],
    });
  });
});

describe("placementTracker local storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("scopes state by student identity and persists profile, applications, notes, and highlights", () => {
    const scopeA = trackerScopeKey({ id: "u1", sid: "202301001" });
    const scopeB = trackerScopeKey({ id: "u2", sid: "202301002" });

    localPlacementTrackerStorage.save(scopeA, {
      version: 1,
      profile: btech(8.25, 0),
      applications: {
        acme: {
          status: "interview",
          note: "Used resume v3",
          updatedAt: "2026-09-02T00:00:00.000Z",
        },
      },
      detectedHighlights: {
        beta: {
          shortlisted: true,
          rounds: ["Online Test"],
          updatedAt: "2026-09-03T00:00:00.000Z",
        },
      },
    });

    const loadedA = localPlacementTrackerStorage.load(scopeA);
    expect(loadedA.profile?.cpi).toBe(8.25);
    expect(loadedA.applications.acme?.status).toBe("interview");
    expect(loadedA.applications.acme?.note).toBe("Used resume v3");
    expect(loadedA.detectedHighlights.beta?.shortlisted).toBe(true);

    // Isolated per student login
    expect(localPlacementTrackerStorage.load(scopeB)).toEqual(
      emptyTrackerState(),
    );

    localPlacementTrackerStorage.clear(scopeA);
    expect(localPlacementTrackerStorage.load(scopeA)).toEqual(
      emptyTrackerState(),
    );
  });

  it("recovers safely from corrupted JSON or invalid values", () => {
    window.localStorage.setItem(
      "attendance_io:placement_tracker:v1:broken",
      "{not-json",
    );
    expect(localPlacementTrackerStorage.load("broken")).toEqual(
      emptyTrackerState(),
    );

    window.localStorage.setItem(
      "attendance_io:placement_tracker:v1:badvalues",
      JSON.stringify({
        profile: { cpi: 15, programme: "B.Tech", activeBacklogs: -2 },
        applications: { x: { status: "bogus_status" } },
      }),
    );
    expect(localPlacementTrackerStorage.load("badvalues")).toEqual(
      emptyTrackerState(),
    );
  });
});
