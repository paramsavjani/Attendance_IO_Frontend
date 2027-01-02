import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { readCachedJson } from "@/lib/offlineCache";
import { PLACEMENTS_URL, savedSeen, setUnreadFrom, type UpdatesTab } from "@/lib/placementUpdates";

/** This season's placement drives and results (backend: /api/placements). */

export interface PlacementSummary {
  companiesOnPortal: number;
  companiesWithSelections: number;
  companiesWithNoSelection?: number;
  /** One per student (best offer); allOffers counts every offer. */
  offers: number;
  allOffers?: number;
  ppos: number;
  campusSelections: number;
  studentsSelected: number;
  /** The batch being placed, its size in the student list, how many have an offer, and that as a %. */
  batchYear?: string | null;
  batchStudents?: number | null;
  batchPlaced?: number | null;
  placedPercent?: number | null;
  highestCtcLpa: number | null;
  highestCtcCompany: string | null;
  averageCtcLpa: number | null;
  resultsUpTo: string | null;
  updatedAt: string | null;
  topRecruiters: { id: string; name: string; selected: number }[];
  /** Students placed on campus each month ("2026-07", no PPOs) and the average of their packages. */
  placedByMonth?: PlacementPlacedMonth[];
  averagePlacedByMonthCtcLpa?: number | null;
  coverage: string;
  /** Month-by-month numbers for the insights charts (older backends leave it out). */
  insights?: PlacementInsights | null;
}

export interface PlacementInsights {
  /** Every offer by the month it was announced ("2026-08"), campus and PPO apart. */
  offersByMonth: { month: string; campus: number; ppo: number }[];
  /** Companies by the month their first B.Tech drive opened. */
  companiesByMonth: InsightCompanyMonth[];
  /** Placed students by their best offer's package (known packages only). */
  packageBands: { label: string; students: number }[];
  /** Companies by the city of their first B.Tech drive, most first. */
  locations: { city: string; companies: number }[];
}

export interface InsightCompanyMonth {
  month: string;
  companies: number;
  averageCtcLpa: number | null;
  internship: number;
  job: number;
  internshipAndJob: number;
  under6: number;
  from6To10: number;
  from10To20: number;
  from20: number;
  packageUnknown: number;
  selected: number;
  noneSelected: number;
  awaiting: number;
}

export interface PlacementPlacedMonth {
  month: string;
  students: number;
  /** Over the students whose package is known; null when none is. */
  averageCtcLpa: number | null;
}

export interface PlacementCompanyCard {
  id: string;
  name: string;
  offerTypes: string[];
  programmes: string[];
  roles: string[];
  /** The B.Tech package range the company list shows: lowest role minimum to highest role maximum. */
  maxCtcLpa: number | null;
  minCtcLpa: number | null;
  minCpi: number | null;
  selectedCount: number;
  ppoCount: number;
  /** The result is out; with selectedCount 0 it means no B.Tech student was selected. */
  resultDeclared?: boolean;
  lastActivity: string | null;
  onPortal: boolean;
  /** Who the company selected (the list can be searched by them). */
  students?: PlacementCardStudent[];
  /** Seniors' interview experiences for this company. */
  experienceCount?: number;
  /** New shortlists, results, drives and dates this student hasn't opened yet. */
  unreadUpdates?: number;
  /** The same, by the tab of the company's page they are on. */
  unreadByTab?: Partial<Record<UpdatesTab, number>>;
  /** Selected master's students per programme ("M.Tech": 2); selectedCount is B.Tech only. Older backends leave these out. */
  mastersSelected?: Record<string, number>;
  /** The advertised package for master's students. */
  minPgCtcLpa?: number | null;
  maxPgCtcLpa?: number | null;
}

export type ProgrammeFilter = "B.Tech" | "M.Tech";

/** Open for the programme. "M.Tech" takes in M.Tech EC too, and any company that selected an M.Tech student. */
export function isForProgramme(c: PlacementCompanyCard, programme: ProgrammeFilter): boolean {
  if (programme === "B.Tech") return c.programmes.includes("B.Tech");
  return c.programmes.some((p) => p.startsWith("M.Tech")) || (c.mastersSelected?.["M.Tech"] ?? 0) > 0;
}

/** What a company's row shows: everyone's numbers, or one programme's when the list is filtered to it. */
export function cardNumbers(c: PlacementCompanyCard, programme?: ProgrammeFilter) {
  const mtech = c.mastersSelected?.["M.Tech"] ?? 0;
  const masters = Object.values(c.mastersSelected ?? {}).reduce((a, b) => a + b, 0);
  if (programme !== "M.Tech") {
    return { placed: c.selectedCount + (programme ? 0 : masters), min: c.minCtcLpa, max: c.maxCtcLpa, resultKnown: true };
  }
  // Master's results from before the app kept them are missing, so none listed is not "0 placed"
  return { placed: mtech, min: c.minPgCtcLpa ?? null, max: c.maxPgCtcLpa ?? null, resultKnown: mtech > 0 };
}

export interface PlacementCardStudent {
  id: string | null;
  name: string | null;
}

/**
 * The card's students a search is about: a roll number (from its start, or its last digits) or words that each
 * start a word of the name ("param", "savjani param"). Under three letters it would match nearly everyone.
 */
export function matchingStudents(students: PlacementCardStudent[] | undefined, query: string): PlacementCardStudent[] {
  const q = query.trim().toLowerCase();
  if (!students || q.length < 3) return [];
  if (/^\d+$/.test(q)) return students.filter((s) => s.id && (s.id.startsWith(q) || s.id.endsWith(q)));
  const words = q.split(/\s+/);
  return students.filter((s) => {
    const name = (s.name ?? "").toLowerCase().split(/\s+/);
    return words.every((w) => name.some((n) => n.startsWith(w)));
  });
}

export interface PlacementList {
  season: string | null;
  summary: PlacementSummary;
  companies: PlacementCompanyCard[];
}

export interface PlacementProfile {
  name: string | null;
  ugPackage: string | null;
  pgPackage: string | null;
  ugCtcMin: number | null;
  ugCtcMax: number | null;
  pgCtcMin: number | null;
  pgCtcMax: number | null;
  stipend: string | null;
  description: string | null;
}

export interface PlacementDrive {
  eventId: number;
  title: string;
  offerType: string | null;
  location: string | null;
  category: string | null;
  ugCpi: number | null;
  pgCpi: number | null;
  openFor: string[];
  openForLabels: string[];
  driveDate: string | null;
  registrationStart: string | null;
  registrationEnd: string | null;
  bond: string | null;
  hasJdFile: boolean;
  /** Text of the drive's job description files (PDF / Word). */
  jdFiles?: PlacementJdFile[];
  profiles: PlacementProfile[];
  source: string | null;
}

/** A JD file's text; when `pdf`, the file as sent can be opened from jdPdfUrl(). */
export interface PlacementJdFile {
  file: string;
  text: string;
  transcribed: boolean;
  original?: string | null;
  pdf?: boolean;
}

/** The JD PDF as the company sent it (DAU students only). */
export function jdPdfUrl(eventId: number, original: string): string {
  return `${API_CONFIG.BASE_URL}/api/placements/jd/${eventId}/${encodeURIComponent(original)}`;
}

export interface PlacementSelection {
  studentId: string | null;
  name: string | null;
  kind: "PPO" | "Campus" | string;
  role: string | null;
  ctc: string | null;
  ctcLpa: number | null;
  stipend: string | null;
  offerType: string | null;
  announcedOn: string | null;
  programme: string | null;
  notes: string | null;
  pictureUrl?: string | null;
}

/** One dated step of a company's process, from the placement cell's schedule mails. */
export interface PlacementEvent {
  stage: "talk" | "test" | "case" | "gd" | "interview" | "process" | string;
  label: string;
  date: string;
  endDate?: string | null;
  /** As the mail says it: "2:30 PM" or "After the talk". */
  time?: string | null;
  venue?: string | null;
  note?: string | null;
}

export interface PlacementShortlistStudent {
  studentId: string;
  name: string;
  role?: string | null;
  pictureUrl?: string | null;
}

/** The students called for one round: B.Tech in `students`, master's in `masters`. */
export interface PlacementShortlist {
  round: string;
  role?: string | null;
  sharedOn: string;
  /** Names added to an earlier list for the same round. */
  extended: boolean;
  waitlist: boolean;
  /** How many others were on the list; older lists have only this, not `masters`. */
  others: number;
  students: PlacementShortlistStudent[];
  masters?: PlacementShortlistStudent[];
}

export interface PlacementCompany extends Omit<PlacementCompanyCard, "roles" | "mastersSelected" | "minPgCtcLpa" | "maxPgCtcLpa"> {
  season: string;
  aliases: string[];
  roles: string[];
  locations: string[];
  drives: PlacementDrive[];
  /** B.Tech students; master's are in mastersSelections. */
  selections: PlacementSelection[];
  mastersSelections?: PlacementSelection[];
  /** Why a declared result has no selections, and when it was announced. */
  resultNote?: string | null;
  resultOn?: string | null;
  /** Older backends leave these two out. */
  schedule?: PlacementEvent[];
  shortlists?: PlacementShortlist[];
  ctcNotes: { role: string | null; ctc: string | null; stipend: string | null; offerType: string | null; notes: string | null }[];
  updatedAt: string | null;
}

/** Thrown for 403: placements are only for DAU students (not the demo login). */
export class PlacementsForbiddenError extends Error {}

/** The list as last loaded on this phone, for drawing before (or without) the network. */
export const savedPlacements = () => readCachedJson<PlacementList>(PLACEMENTS_URL);

export async function fetchPlacements(): Promise<PlacementList> {
  await savedSeen(); // so a company just opened isn't counted again
  const res = await authenticatedFetch(PLACEMENTS_URL);
  if (res.status === 403) throw new PlacementsForbiddenError("forbidden");
  if (!res.ok) throw new Error(`Placements failed: ${res.status}`);
  const list: PlacementList = await res.json();
  setUnreadFrom(list);
  return list;
}

export async function fetchPlacementCompany(id: string): Promise<PlacementCompany | null> {
  const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (res.status === 403) throw new PlacementsForbiddenError("forbidden");
  if (!res.ok) throw new Error(`Placement company failed: ${res.status}`);
  return res.json();
}

// ── Interview experiences ────────────────────────────────────────────────────

export type ExperienceVerdict = "Selected" | "Not selected" | "Not shared";

/** Who wrote an experience, when they chose to be named (selected seniors, or a student who opted in). */
export interface ExperienceAuthor {
  name: string;
  roll: string;
  pictureUrl?: string | null;
}

/** One senior's interview experience at a company, without its text. Anonymous unless `author` is set. */
export interface ExperienceSummary {
  id: string;
  companyId: string;
  company: string;
  /** The company has a page in this season's list. */
  inPlacements: boolean;
  season: string | null;
  offerType: string;
  role: string | null;
  batch: string | null;
  verdict: ExperienceVerdict | string;
  rounds: string[];
  topics: string[];
  summary: string;
  readMinutes: number;
  author?: ExperienceAuthor | null;
}

export interface Experience extends ExperienceSummary {
  /** The experience, as Markdown. */
  body: string;
  words: number;
  drive: { role?: string | null; stipend?: string | null; ctc?: string | null; selects?: string | null; location?: string | null; process?: string[] } | null;
}

export interface ExperienceList {
  total: number;
  companies: { id: string; name: string; inPlacements: boolean; count: number; selected: number }[];
  experiences: ExperienceSummary[];
}

/** The list is small and only changes on a re-import, so it's kept for the app session. */
let experienceListCache: Promise<ExperienceList> | null = null;

export function fetchExperiences(): Promise<ExperienceList> {
  if (!experienceListCache) {
    experienceListCache = (async () => {
      const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/experiences`);
      if (res.status === 403) throw new PlacementsForbiddenError("forbidden");
      if (!res.ok) throw new Error(`Experiences failed: ${res.status}`);
      return res.json();
    })();
    experienceListCache.catch(() => (experienceListCache = null));
  }
  return experienceListCache;
}

export async function fetchExperience(id: string): Promise<Experience | null> {
  const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/experiences/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  if (res.status === 403) throw new PlacementsForbiddenError("forbidden");
  if (!res.ok) throw new Error(`Experience failed: ${res.status}`);
  return res.json();
}

/** "25", "12 – 15" or "—", in LPA. */
export function formatLpa(min: number | null | undefined, max: number | null | undefined): string {
  if (min == null && max == null) return "—";
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
  if (min != null && max != null && min !== max) return `${f(min)} – ${f(max)}`;
  return f((max ?? min) as number);
}

/** "2026-09-02" or "2026-09-02T10:00:00+05:30" → "2 Sep". */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

// ── Sending in an experience ─────────────────────────────────────────────────

export type SubmissionFormat = "LINK" | "TEXT" | "FILE";

export interface ExperienceSubmissionInput {
  company: string;
  role?: string;
  offerType: "Placement" | "Internship" | "PPO";
  verdict: "Selected" | "Not selected" | "Awaiting result";
  format: SubmissionFormat;
  link?: string;
  text?: string;
  fileName?: string;
  /** Publish with the student's name and roll number instead of anonymously. */
  showName: boolean;
}

export interface ExperienceSubmission {
  id: number;
  company: string;
  role: string | null;
  offerType: string;
  verdict: string;
  format: SubmissionFormat;
  /** PENDING until checked, then PUBLISHED or REJECTED */
  status: string;
  submittedAt: string | null;
  showName?: boolean;
}

/** Sends one experience for review. Throws with the server's message (shown to the student as is). */
export async function submitExperience(input: ExperienceSubmissionInput): Promise<ExperienceSubmission> {
  const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/experiences/submissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (res.status === 403) throw new PlacementsForbiddenError("forbidden");
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || "Couldn't send it. Check your connection and try again.");
  return data;
}

export async function fetchMySubmissions(): Promise<ExperienceSubmission[]> {
  const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/experiences/submissions/mine`);
  if (!res.ok) return [];
  return res.json();
}

// ── Asking students to share their own interviews ───────────────────────────

export interface SharePromptCompany {
  companyId: string;
  company: string;
  /** SELECTED: an announced offer. SHORTLISTED: on an interview shortlist. */
  reason: "SELECTED" | "SHORTLISTED";
  /** For SELECTED: PPO | Campus */
  kind: string | null;
  /** Already sent an experience for this company */
  shared: boolean;
}

export interface SharePrompts {
  companies: SharePromptCompany[];
  remaining: number;
}

let promptsCache: { at: number; value: Promise<SharePrompts | null> } | null = null;

/**
 * The companies the signed-in student interviewed with this season and which they've already written up. Kept for a
 * minute so the placements page, the experiences page and the form don't each ask again.
 */
export function fetchSharePrompts(fresh = false): Promise<SharePrompts | null> {
  if (!fresh && promptsCache && Date.now() - promptsCache.at < 60_000) return promptsCache.value;
  const value = authenticatedFetch(`${API_CONFIG.BASE_URL}/api/placements/experiences/share-prompts`)
    .then((res) => (res.ok ? (res.json() as Promise<SharePrompts>) : null))
    .catch(() => null);
  promptsCache = { at: Date.now(), value };
  return value;
}

/** The share form's address with the company (and how it ended) filled in. */
export function shareLink(c: Pick<SharePromptCompany, "company" | "reason" | "kind">): string {
  const p = new URLSearchParams({ company: c.company, reason: c.reason });
  if (c.kind) p.set("kind", c.kind);
  return `/placements/experiences/share?${p.toString()}`;
}
