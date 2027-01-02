import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { card, label } from "@/components/placements/PlacementPieces";
import { StudentAvatar, type PhotoPerson } from "@/components/StudentPhoto";
import { formatDay, type PlacementCompany, type PlacementShortlist } from "@/lib/placements";
import { normalizeRollNumber } from "@/lib/placementTracker";
import { trackPlacements } from "@/lib/placementsTracking";
import { cn } from "@/lib/utils";

/** One row of a company's timeline. Days are ISO dates, so they compare as text. */
interface Step {
  day: string;
  endDay?: string | null;
  /** Where it falls among other steps of the same day. */
  order: number;
  title: string;
  lines: string[];
  kind: "plain" | "shortlist" | "result";
  shortlist?: PlacementShortlist;
}

const STAGE_ORDER: Record<string, number> = { talk: 1, test: 3, case: 5, gd: 6, process: 7, interview: 8 };
const people = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;

/** A list comes out just before the round it is for. */
function shortlistOrder(round: string): number {
  if (/group discussion/i.test(round)) return 5.5;
  if (/case|hackathon/i.test(round)) return 4.5;
  if (/test/i.test(round)) return 2.5;
  return 7.5;
}

function shortlistTitle(l: PlacementShortlist): string {
  const round = /^next round$/i.test(l.round) ? "the next round" : l.round.replace(/^(HR|AI)?(.*)$/, (_, keep = "", rest: string) => keep + rest.toLowerCase());
  if (l.waitlist) return `Waitlist for ${round}`;
  return l.extended ? `More shortlisted for ${round}` : `Shortlist for ${round}`;
}

/** Everything dated about a company, oldest first: registration, talk, tests, shortlists, interviews, results. */
export function timelineOf(c: PlacementCompany): Step[] {
  const steps: Step[] = [];
  const opened = new Set<string>();
  for (const d of c.drives) {
    const day = d.registrationStart?.slice(0, 10);
    if (!day || opened.has(day)) continue;
    opened.add(day);
    steps.push({ day, order: 0, kind: "plain", title: "Registration opened", lines: d.registrationEnd ? [`Open until ${formatDay(d.registrationEnd)}`] : [] });
  }
  for (const e of c.schedule ?? []) {
    steps.push({
      day: e.date,
      endDay: e.endDate,
      order: STAGE_ORDER[e.stage] ?? 7,
      kind: "plain",
      title: e.label,
      lines: [[e.time, e.venue].filter(Boolean).join(" · "), e.note ?? ""].filter(Boolean),
    });
  }
  for (const l of c.shortlists ?? []) {
    steps.push({
      day: l.sharedOn,
      order: shortlistOrder(l.round) + (l.extended || l.waitlist ? 0.1 : 0),
      kind: "shortlist",
      title: shortlistTitle(l),
      lines: [[people(l.students.length), l.role, l.others ? `+${l.others} from master's` : null].filter(Boolean).join(" · ")],
      shortlist: l,
    });
  }
  const results = new Map<string, { campus: number; ppo: number }>();
  for (const s of c.selections) {
    if (!s.announcedOn) continue;
    const n = results.get(s.announcedOn) ?? { campus: 0, ppo: 0 };
    n[s.kind === "PPO" ? "ppo" : "campus"]++;
    results.set(s.announcedOn, n);
  }
  for (const [day, n] of results) {
    if (n.ppo) steps.push({ day, order: 9, kind: "result", title: n.ppo === 1 ? "PPO announced" : "PPOs announced", lines: [people(n.ppo)] });
    if (n.campus) steps.push({ day, order: 9.1, kind: "result", title: "Result announced", lines: [`${n.campus} selected`] });
  }
  if (c.resultOn && !results.has(c.resultOn)) {
    steps.push({ day: c.resultOn, order: 9, kind: "result", title: "Result announced", lines: [c.resultNote?.replace(/^Result announced; o/, "O") ?? "No B.Tech student was selected."] });
  }
  return steps.sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);
}

/** A company's season in order. A shortlist opens to show who was on it; selected students are marked. */
export function CompanyTimeline({ company: c, steps, onPhoto, currentRollNumber }: { company: PlacementCompany; steps: Step[]; onPhoto: (p: PhotoPerson) => void; currentRollNumber?: string | null }) {
  const today = new Date().toLocaleDateString("en-CA");
  const selected = new Set(c.selections.map((s) => s.studentId));
  return (
    <section>
      <h2 className={cn(label, "mb-1.5")}>{steps.some((s) => (s.endDay ?? s.day) >= today) ? "So far and coming up" : "How it went"}</h2>
      <ol className={cn(card, "py-1.5")}>
        {steps.map((s, i) => (
          <StepRow key={i} step={s} first={i === 0} last={i === steps.length - 1} today={today} selected={selected} company={c} onPhoto={onPhoto} currentRollNumber={currentRollNumber} />
        ))}
      </ol>
      <p className="mt-2 px-1 text-[11px] leading-relaxed text-white/35">Dates and shortlists are from the placement cell's mails. A step no mail mentioned isn't here.</p>
    </section>
  );
}

function StepRow({ step: s, first, last, today, selected, company, onPhoto, currentRollNumber }: {
  step: Step;
  first: boolean;
  last: boolean;
  today: string;
  selected: Set<string | null>;
  company: PlacementCompany;
  onPhoto: (p: PhotoPerson) => void;
  currentRollNumber?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const l = s.shortlist;
  const me = normalizeRollNumber(currentRollNumber);
  const meInShortlist = Boolean(me && l?.students.some((p) => normalizeRollNumber(p.studentId) === me));
  const end = s.endDay ?? s.day;
  const when = end < today ? null : s.day <= today ? "Today" : "Upcoming";
  const body = (
    <>
      <span className="w-[46px] shrink-0 pt-px text-right text-[11.5px] font-medium leading-[18px] tabular-nums text-white/45">
        {formatDay(s.day)}
        {s.endDay && <span className="block text-white/35">to {formatDay(s.endDay)}</span>}
      </span>
      <span className="relative flex w-3 shrink-0 justify-center self-stretch" aria-hidden>
        {!first && <span className="absolute -top-2.5 h-[14px] w-px bg-white/[0.12]" />}
        {!last && <span className="absolute -bottom-2.5 top-[14px] w-px bg-white/[0.12]" />}
        <span
          className={cn(
            "relative mt-[5px] h-[9px] w-[9px] rounded-full",
            when === "Upcoming" ? "border-[1.5px] border-white/40" : s.kind === "result" ? "bg-emerald-400" : s.kind === "shortlist" ? "bg-violet-400" : "bg-white/45",
          )}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-[13.5px] font-semibold leading-[18px]">{s.title}</span>
          {meInShortlist && <span className="shrink-0 rounded bg-violet-400/25 px-1 text-[9.5px] font-bold uppercase text-violet-200">You</span>}
          {when && <span className={cn("shrink-0 rounded px-1 text-[9.5px] font-bold uppercase", when === "Today" ? "bg-emerald-400/15 text-emerald-300" : "bg-white/[0.08] text-white/55")}>{when}</span>}
        </span>
        {s.lines.map((line) => (
          <span key={line} className="mt-0.5 block text-[11.5px] leading-snug text-white/45">{line}</span>
        ))}
      </span>
    </>
  );
  if (!l) return <li className="flex gap-2.5 px-3.5 py-2.5">{body}</li>;
  return (
    <li className={cn(meInShortlist && "bg-violet-500/[0.06]")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          if (!open) trackPlacements("shortlist_open", { companyId: company.id, company: company.name, round: l.round, students: l.students.length });
          setOpen((o) => !o);
        }}
        className="flex w-full gap-2.5 px-3.5 py-2.5 text-left transition-colors active:bg-white/[0.06]"
      >
        {body}
        <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-white/30 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="my-1 divide-y divide-white/[0.05] border-y border-white/[0.06] bg-black/20">
          {l.students.map((p) => {
            const isMe = Boolean(me && normalizeRollNumber(p.studentId) === me);
            return (
              <li key={p.studentId} className={cn("flex items-center gap-3 px-3.5 py-2", isMe && "bg-violet-500/10")}>
                <StudentAvatar person={{ name: p.name, rollNumber: p.studentId, pictureUrl: p.pictureUrl }} onOpen={onPhoto} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[13px] font-medium">{p.name}</p>
                    {isMe && <span className="shrink-0 rounded bg-violet-400/25 px-1 text-[9.5px] font-bold uppercase text-violet-200">You</span>}
                  </div>
                  <p className="truncate text-[11.5px] text-white/45">{[p.studentId, p.role].filter(Boolean).join(" · ")}</p>
                </div>
                {selected.has(p.studentId) && <span className="shrink-0 rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">Selected</span>}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
