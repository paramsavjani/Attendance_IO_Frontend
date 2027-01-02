import { useEffect, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  HelpCircle,
  Lock,
  NotebookPen,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { card, label } from "@/components/placements/PlacementPieces";
import { cn } from "@/lib/utils";
import {
  APPLICATION_STATUSES,
  BRANCH_SUGGESTIONS,
  PROGRAMME_OPTIONS,
  type ApplicationEntry,
  type ApplicationStatus,
  type EligibilityProfile,
  type EligibilityResult,
  type ProgrammeOption,
} from "@/lib/placementTracker";

// ── Eligibility Badge ────────────────────────────────────────────────────────

const ELIGIBILITY_STYLES: Record<
  EligibilityResult["kind"],
  { classes: string; Icon: typeof CheckCircle2 }
> = {
  eligible: {
    classes: "border-emerald-400/25 bg-emerald-400/12 text-emerald-300",
    Icon: CheckCircle2,
  },
  need_cpi: {
    classes: "border-amber-400/25 bg-amber-400/12 text-amber-200",
    Icon: AlertCircle,
  },
  not_eligible: {
    classes: "border-rose-400/25 bg-rose-400/12 text-rose-300",
    Icon: XCircle,
  },
  unknown_cutoff: {
    classes: "border-white/[0.1] bg-white/[0.06] text-white/55",
    Icon: HelpCircle,
  },
};

export function EligibilityBadge({
  result,
  compact = false,
  className,
}: {
  result: EligibilityResult;
  compact?: boolean;
  className?: string;
}) {
  const { classes, Icon } = ELIGIBILITY_STYLES[result.kind];
  return (
    <span
      title={result.detail}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md border font-semibold leading-none",
        compact ? "px-1.5 py-0.5 text-[9.5px]" : "px-2 py-1 text-[10.5px]",
        classes,
        className,
      )}
    >
      <Icon className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      <span>{result.label}</span>
    </span>
  );
}

// ── Application Status Pill ──────────────────────────────────────────────────

const STATUS_STYLES: Record<ApplicationStatus, string> = {
  saved: "border-white/[0.12] bg-white/[0.08] text-white/75",
  applied: "border-sky-400/25 bg-sky-400/12 text-sky-200",
  shortlisted: "border-violet-400/25 bg-violet-400/15 text-violet-200",
  interview: "border-amber-400/25 bg-amber-400/15 text-amber-200",
  offer: "border-emerald-400/30 bg-emerald-400/15 text-emerald-300",
  rejected: "border-rose-400/25 bg-rose-400/12 text-rose-300",
};

export function StatusPill({
  status,
  className,
}: {
  status: ApplicationStatus;
  className?: string;
}) {
  const meta = APPLICATION_STATUSES.find((s) => s.key === status);
  if (!meta) return null;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold leading-none",
        STATUS_STYLES[status],
        className,
      )}
    >
      {status === "saved" && <Bookmark className="h-2.5 w-2.5" />}
      {meta.label}
    </span>
  );
}

// ── Student Match Highlight Pill ─────────────────────────────────────────────

export function StudentMatchPill({
  kind,
  className,
}: {
  kind: "selected" | "shortlisted";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide leading-none",
        kind === "selected"
          ? "border-emerald-400/35 bg-emerald-400/20 text-emerald-200"
          : "border-violet-400/35 bg-violet-400/20 text-violet-200",
        className,
      )}
    >
      <Sparkles className="h-2.5 w-2.5" />
      {kind === "selected" ? "Selected" : "Shortlisted"}
    </span>
  );
}

// ── Private Eligibility Profile Card ─────────────────────────────────────────

export function EligibilityProfileCard({
  profile,
  onSave,
  onClear,
  defaultOpen = false,
}: {
  profile: EligibilityProfile | null;
  onSave: (input: Omit<EligibilityProfile, "updatedAt">) => boolean;
  onClear: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [cpiText, setCpiText] = useState(profile ? String(profile.cpi) : "");
  const [programme, setProgramme] = useState<ProgrammeOption>(
    profile?.programme ?? "B.Tech",
  );
  const [branch, setBranch] = useState(profile?.branch ?? "");
  const [backlogsText, setBacklogsText] = useState(
    profile ? String(profile.activeBacklogs) : "0",
  );
  const [error, setError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  useEffect(() => {
    setCpiText(profile ? String(profile.cpi) : "");
    setProgramme(profile?.programme ?? "B.Tech");
    setBranch(profile?.branch ?? "");
    setBacklogsText(profile ? String(profile.activeBacklogs) : "0");
  }, [profile]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCpi = Number(cpiText.trim());
    if (!cpiText.trim() || !Number.isFinite(parsedCpi) || parsedCpi < 0 || parsedCpi > 10) {
      setError("Enter a valid CPI between 0 and 10.");
      return;
    }
    const parsedBacklogs = Number(backlogsText.trim() || "0");
    if (!Number.isFinite(parsedBacklogs) || parsedBacklogs < 0 || !Number.isInteger(parsedBacklogs)) {
      setError("Active backlogs must be a whole number (0 or more).");
      return;
    }
    setError(null);
    const ok = onSave({
      cpi: Math.round(parsedCpi * 100) / 100,
      programme,
      branch: branch.trim() || undefined,
      activeBacklogs: parsedBacklogs,
    });
    if (ok) {
      setSavedFlash(true);
      setOpen(false);
      setTimeout(() => setSavedFlash(false), 1800);
    }
  };

  return (
    <section className={card}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors active:bg-white/[0.06]"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
          <SlidersHorizontal className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight">
            <span>My eligibility profile</span>
            <Lock className="h-3 w-3 text-white/35" aria-label="Private on this device" />
          </span>
          <span className="mt-0.5 block truncate text-[11px] text-white/45">
            {savedFlash
              ? "Saved privately on this device"
              : profile
                ? [
                    `${profile.cpi.toFixed(2)} CPI`,
                    profile.programme,
                    profile.branch,
                    `${profile.activeBacklogs} active backlog${profile.activeBacklogs === 1 ? "" : "s"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Set CPI, branch & backlogs to see badges on every company"}
          </span>
        </span>
        <span className="shrink-0 text-[11px] font-medium text-violet-300">
          {open ? "Close" : profile ? "Edit" : "Set up"}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-white/30 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <form
          onSubmit={handleSave}
          className="space-y-3 border-t border-white/[0.06] bg-black/20 px-3.5 py-3"
        >
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">
                CPI (0–10)
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                max="10"
                value={cpiText}
                onChange={(e) => setCpiText(e.target.value)}
                placeholder="e.g. 7.85"
                className="h-10 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 text-[13.5px] text-white outline-none placeholder:text-white/30 focus:border-emerald-400/40"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">
                Active backlogs
              </span>
              <input
                type="number"
                inputMode="numeric"
                step="1"
                min="0"
                value={backlogsText}
                onChange={(e) => setBacklogsText(e.target.value)}
                placeholder="0"
                className="h-10 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 text-[13.5px] text-white outline-none placeholder:text-white/30 focus:border-emerald-400/40"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">
                Programme
              </span>
              <select
                value={programme}
                onChange={(e) => setProgramme(e.target.value as ProgrammeOption)}
                className="h-10 w-full rounded-xl border border-white/[0.1] bg-[#161618] px-2.5 text-[13.5px] text-white outline-none focus:border-emerald-400/40"
              >
                {PROGRAMME_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.06em] text-white/45">
                Branch (optional)
              </span>
              <input
                type="text"
                list="placement-branch-suggestions"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="e.g. ICT, MnC"
                maxLength={40}
                className="h-10 w-full rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 text-[13.5px] text-white outline-none placeholder:text-white/30 focus:border-emerald-400/40"
              />
              <datalist id="placement-branch-suggestions">
                {BRANCH_SUGGESTIONS.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </label>
          </div>

          {error && (
            <p className="text-[11.5px] font-medium text-rose-300">{error}</p>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <p className="flex min-w-0 items-center gap-1 text-[10.5px] text-white/40">
              <Lock className="h-3 w-3 shrink-0" />
              <span className="truncate">Stored only on this device</span>
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {profile && (
                <button
                  type="button"
                  onClick={() => {
                    onClear();
                    setOpen(false);
                  }}
                  aria-label="Clear eligibility profile"
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/[0.08] bg-white/[0.04] px-2.5 text-[12px] font-medium text-white/60 active:bg-white/[0.08]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
              <button
                type="submit"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-[12px] font-semibold text-black active:scale-95"
              >
                <Check className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

// ── Personal Application Status Tracker Card ─────────────────────────────────

export function ApplicationTrackerCard({
  entry,
  onStatusChange,
  onNoteChange,
}: {
  entry: ApplicationEntry | undefined;
  onStatusChange: (status: ApplicationStatus | undefined) => void;
  onNoteChange: (note: string) => void;
}) {
  const [noteDraft, setNoteDraft] = useState(entry?.note ?? "");
  const [noteOpen, setNoteOpen] = useState(Boolean(entry?.note));

  useEffect(() => {
    setNoteDraft(entry?.note ?? "");
    if (entry?.note) setNoteOpen(true);
  }, [entry?.note]);

  const activeStatus = entry?.status;

  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between px-1">
        <h2 className={cn(label, "flex items-center gap-1.5 px-0")}>
          <Lock className="h-3 w-3" /> My tracker
        </h2>
        <span className="text-[10.5px] text-white/35">Private · saved locally</span>
      </div>
      <div className={cn(card, "space-y-3 px-3.5 py-3")}>
        <div className="flex flex-wrap gap-1.5">
          {APPLICATION_STATUSES.map((s) => {
            const active = activeStatus === s.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={active}
                onClick={() => onStatusChange(active ? undefined : s.key)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors active:scale-95",
                  active
                    ? STATUS_STYLES[s.key]
                    : "border-white/[0.08] bg-white/[0.03] text-white/55 hover:bg-white/[0.06]",
                )}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {noteOpen ? (
          <div className="space-y-1">
            <textarea
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                onNoteChange(e.target.value);
              }}
              placeholder="Private note (e.g. resume v3 used, referral, prep topics)"
              rows={2}
              maxLength={500}
              className="w-full resize-none rounded-xl border border-white/[0.08] bg-black/25 px-3 py-2 text-[12px] leading-relaxed text-white outline-none placeholder:text-white/30 focus:border-violet-400/40"
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setNoteOpen(true)}
            className="flex items-center gap-1.5 text-[11.5px] font-medium text-white/50 hover:text-white/75"
          >
            <NotebookPen className="h-3.5 w-3.5" />
            Add a private note (e.g. resume version used)
          </button>
        )}
      </div>
    </section>
  );
}
