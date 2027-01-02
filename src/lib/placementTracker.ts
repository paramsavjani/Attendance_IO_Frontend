import { useCallback, useEffect, useState } from "react";
import type {
  PlacementCompany,
  PlacementCompanyCard,
  PlacementDrive,
} from "@/lib/placements";

/**
 * Pillar 1: Personal Placement Eligibility & Application Tracker.
 *
 * Strictly client-side / private (account-scoped localStorage).
 * All persistence goes through `PlacementTrackerStorage` so a backend
 * implementation can be swapped in later without touching callers.
 */

// ── Types ────────────────────────────────────────────────────────────────────

export type ProgrammeOption =
  | "B.Tech"
  | "M.Tech"
  | "M.Sc"
  | "M.Des"
  | "PhD"
  | "Other";

export const PROGRAMME_OPTIONS: readonly ProgrammeOption[] = [
  "B.Tech",
  "M.Tech",
  "M.Sc",
  "M.Des",
  "PhD",
  "Other",
] as const;

export const BRANCH_SUGGESTIONS: readonly string[] = [
  "ICT",
  "ICT (CS)",
  "MnC",
  "EVD",
  "CSE",
  "IT",
  "DS",
  "Other",
] as const;

export interface EligibilityProfile {
  /** Student's current CPI (0 to 10). */
  cpi: number;
  programme: ProgrammeOption;
  /** Optional branch label (e.g. ICT, ICT (CS), MnC, EVD). */
  branch?: string;
  /** Number of active backlogs (>= 0). */
  activeBacklogs: number;
  updatedAt: string;
}

export type ApplicationStatus =
  | "saved"
  | "applied"
  | "shortlisted"
  | "interview"
  | "offer"
  | "rejected";

export const APPLICATION_STATUSES: readonly {
  key: ApplicationStatus;
  label: string;
}[] = [
  { key: "saved", label: "Saved" },
  { key: "applied", label: "Applied" },
  { key: "shortlisted", label: "Shortlisted" },
  { key: "interview", label: "Interview" },
  { key: "offer", label: "Offer" },
  { key: "rejected", label: "Rejected" },
] as const;

export interface ApplicationEntry {
  status?: ApplicationStatus;
  /** Private note (e.g. resume version used, prep reminder). */
  note?: string;
  updatedAt: string;
}

export interface DetectedHighlight {
  shortlisted?: boolean;
  rounds?: string[];
  updatedAt: string;
}

export interface PlacementTrackerState {
  version: 1;
  profile: EligibilityProfile | null;
  applications: Record<string, ApplicationEntry>;
  /** Local memory of shortlist hits spotted when a company page was opened. */
  detectedHighlights: Record<string, DetectedHighlight>;
}

export interface PlacementTrackerStorage {
  load(scopeKey: string): PlacementTrackerState;
  save(scopeKey: string, state: PlacementTrackerState): void;
  clear(scopeKey: string): void;
}

export type EligibilityKind =
  | "eligible"
  | "need_cpi"
  | "not_eligible"
  | "unknown_cutoff";

export interface EligibilityResult {
  kind: EligibilityKind;
  /** Short badge text, e.g. "Eligible", "Need +0.35 CPI", "Cutoff not listed". */
  label: string;
  /** Human-friendly detail line for tooltips or company headers. */
  detail: string;
  /** When kind === "need_cpi", the positive CPI shortfall (rounded to 2 dp). */
  cpiDelta?: number;
  /** Effective cutoff evaluated (when known). */
  cutoff?: number | null;
  /** True when the student has active backlogs and the drive doesn't specify backlog rules. */
  backlogUnverified?: boolean;
  /** For multi-drive companies: how many drives match / total drives evaluated. */
  eligibleDrivesCount?: number;
  totalDrivesCount?: number;
}

export interface DriveEligibilityResult extends EligibilityResult {
  eventId: number;
  title: string;
}

export interface CompanyEligibilitySummary extends EligibilityResult {
  drives: DriveEligibilityResult[];
}

export interface StudentCompanyMatches {
  selected: boolean;
  selectedRoles: string[];
  shortlisted: boolean;
  shortlistRounds: string[];
}

// ── Storage (backend-replaceable) ────────────────────────────────────────────

const STORAGE_PREFIX = "attendance_io:placement_tracker:v1:";
const CHANGE_EVENT = "placement-tracker:change";

export function emptyTrackerState(): PlacementTrackerState {
  return {
    version: 1,
    profile: null,
    applications: {},
    detectedHighlights: {},
  };
}

export function trackerScopeKey(identity: {
  id?: string | null;
  rollNumber?: string | null;
  sid?: string | null;
} | null | undefined): string {
  const raw = identity?.id ?? identity?.rollNumber ?? identity?.sid ?? "local";
  return String(raw).trim().toLowerCase() || "local";
}

function storageKeyFor(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey}`;
}

function sanitizeProfile(value: unknown): EligibilityProfile | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const cpi = typeof v.cpi === "number" ? v.cpi : Number(v.cpi);
  if (!Number.isFinite(cpi) || cpi < 0 || cpi > 10) return null;
  const programme = PROGRAMME_OPTIONS.includes(v.programme as ProgrammeOption)
    ? (v.programme as ProgrammeOption)
    : "B.Tech";
  const activeBacklogsRaw =
    typeof v.activeBacklogs === "number"
      ? v.activeBacklogs
      : Number(v.activeBacklogs);
  const activeBacklogs =
    Number.isFinite(activeBacklogsRaw) && activeBacklogsRaw >= 0
      ? Math.floor(activeBacklogsRaw)
      : 0;
  const branch =
    typeof v.branch === "string" && v.branch.trim()
      ? v.branch.trim().slice(0, 40)
      : undefined;
  return {
    cpi: Math.round(cpi * 100) / 100,
    programme,
    branch,
    activeBacklogs,
    updatedAt:
      typeof v.updatedAt === "string" ? v.updatedAt : new Date().toISOString(),
  };
}

const VALID_STATUSES = new Set<ApplicationStatus>(
  APPLICATION_STATUSES.map((s) => s.key),
);

function sanitizeState(raw: unknown): PlacementTrackerState {
  if (!raw || typeof raw !== "object") return emptyTrackerState();
  const obj = raw as Record<string, unknown>;
  const profile = sanitizeProfile(obj.profile);
  const applications: Record<string, ApplicationEntry> = {};
  if (obj.applications && typeof obj.applications === "object") {
    for (const [id, entry] of Object.entries(
      obj.applications as Record<string, unknown>,
    )) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      const status =
        typeof e.status === "string" &&
        VALID_STATUSES.has(e.status as ApplicationStatus)
          ? (e.status as ApplicationStatus)
          : undefined;
      const note =
        typeof e.note === "string" && e.note.length > 0
          ? e.note.slice(0, 500)
          : undefined;
      if (!status && !note) continue;
      applications[id] = {
        status,
        note,
        updatedAt:
          typeof e.updatedAt === "string"
            ? e.updatedAt
            : new Date().toISOString(),
      };
    }
  }
  const detectedHighlights: Record<string, DetectedHighlight> = {};
  if (obj.detectedHighlights && typeof obj.detectedHighlights === "object") {
    for (const [id, entry] of Object.entries(
      obj.detectedHighlights as Record<string, unknown>,
    )) {
      if (!entry || typeof entry !== "object") continue;
      const e = entry as Record<string, unknown>;
      if (!e.shortlisted) continue;
      const rounds = Array.isArray(e.rounds)
        ? e.rounds.filter((r): r is string => typeof r === "string")
        : undefined;
      detectedHighlights[id] = {
        shortlisted: true,
        rounds,
        updatedAt:
          typeof e.updatedAt === "string"
            ? e.updatedAt
            : new Date().toISOString(),
      };
    }
  }
  return {
    version: 1,
    profile,
    applications,
    detectedHighlights,
  };
}

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const localPlacementTrackerStorage: PlacementTrackerStorage = {
  load(scopeKey: string): PlacementTrackerState {
    const ls = getSafeLocalStorage();
    if (!ls) return emptyTrackerState();
    try {
      const raw = ls.getItem(storageKeyFor(scopeKey));
      if (!raw) return emptyTrackerState();
      return sanitizeState(JSON.parse(raw));
    } catch {
      return emptyTrackerState();
    }
  },
  save(scopeKey: string, state: PlacementTrackerState): void {
    const ls = getSafeLocalStorage();
    if (!ls) return;
    try {
      ls.setItem(storageKeyFor(scopeKey), JSON.stringify(state));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(CHANGE_EVENT, { detail: { scopeKey } }),
        );
      }
    } catch {
      // Storage quota or privacy mode — ignore gracefully
    }
  },
  clear(scopeKey: string): void {
    const ls = getSafeLocalStorage();
    if (!ls) return;
    try {
      ls.removeItem(storageKeyFor(scopeKey));
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(CHANGE_EVENT, { detail: { scopeKey } }),
        );
      }
    } catch {
      // Ignore
    }
  },
};

// ── Validation & Formatting Helpers ──────────────────────────────────────────

export function formatCpiDelta(delta: number): string {
  return `+${Math.max(0.01, delta).toFixed(2)}`;
}

export function normalizeRollNumber(
  value: string | null | undefined,
): string {
  return (value ?? "").trim().toLowerCase();
}

export function isPgProgramme(programme: ProgrammeOption): boolean {
  return programme === "M.Tech" || programme === "M.Sc" || programme === "M.Des" || programme === "PhD";
}

function normalizeProgrammeToken(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Checks whether a student's programme (and optionally branch) matches
 * a list of eligible programme labels from the placement portal.
 * Returns `true` when the list is empty (unspecified = don't falsely block).
 */
export function matchesProgrammeList(
  profile: EligibilityProfile,
  list: string[],
): boolean {
  const cleaned = list.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) return true;

  const target = normalizeProgrammeToken(profile.programme);
  const aliases = new Set<string>([target]);
  if (profile.programme === "B.Tech") {
    aliases.add("btech");
    aliases.add("ug");
    aliases.add("undergraduate");
    aliases.add("be");
  } else if (profile.programme === "M.Tech") {
    aliases.add("mtech");
    aliases.add("pg");
    aliases.add("postgraduate");
  } else if (profile.programme === "M.Sc") {
    aliases.add("msc");
    aliases.add("pg");
    aliases.add("postgraduate");
  } else if (profile.programme === "M.Des") {
    aliases.add("mdes");
    aliases.add("pg");
    aliases.add("postgraduate");
  } else if (profile.programme === "PhD") {
    aliases.add("phd");
  }

  return cleaned.some((entry) => {
    const token = normalizeProgrammeToken(entry);
    if (!token) return false;
    if (token === "all" || token === "allprogrammes" || token === "allprograms") {
      return true;
    }
    for (const a of aliases) {
      if (token.includes(a)) return true;
    }
    return false;
  });
}

// ── Eligibility Evaluators ───────────────────────────────────────────────────

/**
 * Evaluate CPI + programme + optional maxBacklogs against one cutoff.
 */
function evaluateSingleTarget(
  profile: EligibilityProfile,
  options: {
    cutoff: number | null | undefined;
    programmes: string[];
    maxBacklogs?: number | null;
  },
): EligibilityResult {
  const backlogUnverified =
    profile.activeBacklogs > 0 && options.maxBacklogs == null;

  if (!matchesProgrammeList(profile, options.programmes)) {
    return {
      kind: "not_eligible",
      label: "Not Eligible",
      detail: `Open for ${options.programmes.join(", ")} only`,
      cutoff: options.cutoff ?? null,
    };
  }

  if (
    options.maxBacklogs != null &&
    profile.activeBacklogs > options.maxBacklogs
  ) {
    return {
      kind: "not_eligible",
      label: "Not Eligible",
      detail: `Requires ≤ ${options.maxBacklogs} active backlog${options.maxBacklogs === 1 ? "" : "s"}`,
      cutoff: options.cutoff ?? null,
    };
  }

  const cutoff = options.cutoff ?? null;
  if (cutoff == null || !Number.isFinite(cutoff)) {
    return {
      kind: "unknown_cutoff",
      label: "Cutoff not listed",
      detail: backlogUnverified
        ? "No CPI cutoff listed on portal · backlog rule not listed"
        : "No CPI cutoff listed on portal",
      cutoff: null,
      backlogUnverified,
    };
  }

  // Round to 2 decimal places to avoid floating-point quirks like 7.0 - 6.8 = 0.20000000000000018
  const rawDelta = Math.round((cutoff - profile.cpi) * 100) / 100;
  if (rawDelta > 0) {
    return {
      kind: "need_cpi",
      label: `Need ${formatCpiDelta(rawDelta)} CPI`,
      detail: `Cutoff is ${cutoff} CPI (you have ${profile.cpi.toFixed(2)})`,
      cpiDelta: rawDelta,
      cutoff,
      backlogUnverified,
    };
  }

  return {
    kind: "eligible",
    label: "Eligible",
    detail: backlogUnverified
      ? `Meets ${cutoff} CPI cutoff · check backlog policy`
      : `Meets ${cutoff} CPI cutoff`,
    cutoff,
    backlogUnverified,
  };
}

/**
 * Evaluate a company card from the Placements list view.
 * Note: PlacementCompanyCard provides `minCpi` (lowest cutoff across roles)
 * and `programmes` (list of programmes).
 */
export function evaluateCardEligibility(
  profile: EligibilityProfile,
  card: Pick<PlacementCompanyCard, "minCpi" | "programmes">,
  maxBacklogs?: number | null,
): EligibilityResult {
  return evaluateSingleTarget(profile, {
    cutoff: card.minCpi,
    programmes: card.programmes ?? [],
    maxBacklogs,
  });
}

/**
 * Pick the right CPI cutoff for a drive based on the student's programme tier.
 */
function cutoffForDrive(
  profile: EligibilityProfile,
  drive: Pick<PlacementDrive, "ugCpi" | "pgCpi">,
): number | null {
  if (isPgProgramme(profile.programme)) {
    return drive.pgCpi ?? null;
  }
  return drive.ugCpi ?? null;
}

/**
 * Evaluate a single drive (which may host one or more roles).
 */
export function evaluateDriveEligibility(
  profile: EligibilityProfile,
  drive: Pick<PlacementDrive, "eventId" | "title" | "ugCpi" | "pgCpi" | "openFor" | "openForLabels">,
): DriveEligibilityResult {
  const programmes =
    drive.openForLabels && drive.openForLabels.length > 0
      ? drive.openForLabels
      : drive.openFor ?? [];
  const res = evaluateSingleTarget(profile, {
    cutoff: cutoffForDrive(profile, drive),
    programmes,
  });
  return {
    ...res,
    eventId: drive.eventId,
    title: drive.title,
  };
}

/**
 * Evaluate a full company page with potentially multiple drives/roles
 * having different CPI cutoffs or programme restrictions.
 */
export function evaluateCompanyEligibility(
  profile: EligibilityProfile,
  company: Pick<PlacementCompany, "minCpi" | "programmes" | "drives">,
): CompanyEligibilitySummary {
  const drives = (company.drives ?? []).map((d) =>
    evaluateDriveEligibility(profile, d),
  );

  if (drives.length === 0) {
    const fallback = evaluateSingleTarget(profile, {
      cutoff: company.minCpi,
      programmes: company.programmes ?? [],
    });
    return { ...fallback, drives: [] };
  }

  const totalDrivesCount = drives.length;
  const eligibleDrives = drives.filter((d) => d.kind === "eligible");
  if (eligibleDrives.length > 0) {
    const best = eligibleDrives.reduce((a, b) =>
      (a.cutoff ?? Infinity) <= (b.cutoff ?? Infinity) ? a : b,
    );
    const hasMixed = eligibleDrives.length < totalDrivesCount;
    return {
      kind: "eligible",
      label: hasMixed
        ? `Eligible (${eligibleDrives.length}/${totalDrivesCount})`
        : "Eligible",
      detail: hasMixed
        ? `Eligible for ${eligibleDrives.length} of ${totalDrivesCount} drives`
        : best.detail,
      cutoff: best.cutoff,
      backlogUnverified: eligibleDrives.some((d) => d.backlogUnverified),
      eligibleDrivesCount: eligibleDrives.length,
      totalDrivesCount,
      drives,
    };
  }

  const unknownDrives = drives.filter((d) => d.kind === "unknown_cutoff");
  const needCpiDrives = drives
    .filter((d) => d.kind === "need_cpi" && d.cpiDelta != null)
    .sort((a, b) => (a.cpiDelta ?? Infinity) - (b.cpiDelta ?? Infinity));

  if (needCpiDrives.length > 0 && unknownDrives.length === 0) {
    const closest = needCpiDrives[0];
    return {
      ...closest,
      detail:
        totalDrivesCount > 1
          ? `Closest drive needs ${formatCpiDelta(closest.cpiDelta!)} CPI (${closest.cutoff} cutoff)`
          : closest.detail,
      eligibleDrivesCount: 0,
      totalDrivesCount,
      drives,
    };
  }

  if (unknownDrives.length > 0) {
    const first = unknownDrives[0];
    return {
      ...first,
      detail:
        needCpiDrives.length > 0
          ? `${unknownDrives.length} drive${unknownDrives.length === 1 ? "" : "s"} without cutoff listed; closest listed needs ${formatCpiDelta(needCpiDrives[0].cpiDelta!)} CPI`
          : first.detail,
      eligibleDrivesCount: 0,
      totalDrivesCount,
      drives,
    };
  }

  // All drives are not_eligible (e.g. programme mismatch)
  return {
    kind: "not_eligible",
    label: "Not Eligible",
    detail: drives[0].detail,
    eligibleDrivesCount: 0,
    totalDrivesCount,
    drives,
  };
}

// ── Roll-number Highlight Matchers ───────────────────────────────────────────

export function isStudentSelectedInCard(
  card: Pick<PlacementCompanyCard, "students">,
  rollNumber: string | null | undefined,
): boolean {
  const me = normalizeRollNumber(rollNumber);
  if (!me || !card.students?.length) return false;
  return card.students.some((s) => normalizeRollNumber(s.id) === me);
}

export function findStudentMatchesInCompany(
  company: Pick<PlacementCompany, "selections" | "shortlists">,
  rollNumber: string | null | undefined,
): StudentCompanyMatches {
  const me = normalizeRollNumber(rollNumber);
  if (!me) {
    return {
      selected: false,
      selectedRoles: [],
      shortlisted: false,
      shortlistRounds: [],
    };
  }

  const selectedItems = (company.selections ?? []).filter(
    (s) => normalizeRollNumber(s.studentId) === me,
  );
  const selectedRoles = Array.from(
    new Set(
      selectedItems
        .map((s) => s.role?.trim())
        .filter((r): r is string => Boolean(r)),
    ),
  );

  const shortlistRounds = Array.from(
    new Set(
      (company.shortlists ?? [])
        .filter((l) =>
          (l.students ?? []).some((s) => normalizeRollNumber(s.studentId) === me),
        )
        .map((l) => l.round),
    ),
  );

  return {
    selected: selectedItems.length > 0,
    selectedRoles,
    shortlisted: shortlistRounds.length > 0,
    shortlistRounds,
  };
}

// ── React Hook ───────────────────────────────────────────────────────────────

export function usePlacementTracker(
  scopeKey: string,
  storage: PlacementTrackerStorage = localPlacementTrackerStorage,
) {
  const [state, setState] = useState<PlacementTrackerState>(() =>
    storage.load(scopeKey),
  );

  useEffect(() => {
    setState(storage.load(scopeKey));
  }, [scopeKey, storage]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onCustomChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scopeKey?: string }>).detail;
      if (!detail?.scopeKey || detail.scopeKey === scopeKey) {
        setState(storage.load(scopeKey));
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === storageKeyFor(scopeKey)) {
        setState(storage.load(scopeKey));
      }
    };
    window.addEventListener(CHANGE_EVENT, onCustomChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onCustomChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [scopeKey, storage]);

  const updateState = useCallback(
    (updater: (prev: PlacementTrackerState) => PlacementTrackerState) => {
      setState((prev) => {
        const next = updater(prev);
        storage.save(scopeKey, next);
        return next;
      });
    },
    [scopeKey, storage],
  );

  const saveProfile = useCallback(
    (input: Omit<EligibilityProfile, "updatedAt">) => {
      const cleaned = sanitizeProfile({
        ...input,
        updatedAt: new Date().toISOString(),
      });
      if (!cleaned) return false;
      updateState((prev) => ({ ...prev, profile: cleaned }));
      return true;
    },
    [updateState],
  );

  const clearProfile = useCallback(() => {
    updateState((prev) => ({ ...prev, profile: null }));
  }, [updateState]);

  const setApplicationStatus = useCallback(
    (companyId: string, status: ApplicationStatus | undefined) => {
      updateState((prev) => {
        const current = prev.applications[companyId];
        const nextApps = { ...prev.applications };
        if (!status && !current?.note) {
          delete nextApps[companyId];
        } else {
          nextApps[companyId] = {
            ...current,
            status,
            updatedAt: new Date().toISOString(),
          };
        }
        return { ...prev, applications: nextApps };
      });
    },
    [updateState],
  );

  const setApplicationNote = useCallback(
    (companyId: string, note: string) => {
      const trimmed = note.slice(0, 500);
      updateState((prev) => {
        const current = prev.applications[companyId];
        const nextApps = { ...prev.applications };
        if (!trimmed.trim() && !current?.status) {
          delete nextApps[companyId];
        } else {
          nextApps[companyId] = {
            ...current,
            note: trimmed.length > 0 ? trimmed : undefined,
            updatedAt: new Date().toISOString(),
          };
        }
        return { ...prev, applications: nextApps };
      });
    },
    [updateState],
  );

  const recordShortlistHighlight = useCallback(
    (companyId: string, shortlisted: boolean, rounds: string[]) => {
      updateState((prev) => {
        const existing = prev.detectedHighlights[companyId];
        if (!shortlisted && !existing) return prev;
        if (
          shortlisted &&
          existing?.shortlisted &&
          existing.rounds?.join("|") === rounds.join("|")
        ) {
          return prev;
        }
        const nextHighlights = { ...prev.detectedHighlights };
        if (!shortlisted) {
          delete nextHighlights[companyId];
        } else {
          nextHighlights[companyId] = {
            shortlisted: true,
            rounds,
            updatedAt: new Date().toISOString(),
          };
        }
        return { ...prev, detectedHighlights: nextHighlights };
      });
    },
    [updateState],
  );

  return {
    profile: state.profile,
    applications: state.applications,
    detectedHighlights: state.detectedHighlights,
    saveProfile,
    clearProfile,
    setApplicationStatus,
    setApplicationNote,
    recordShortlistHighlight,
  };
}
