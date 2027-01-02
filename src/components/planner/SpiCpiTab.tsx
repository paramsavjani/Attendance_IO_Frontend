import { useMemo } from "react";
import { Lock, Unlock, AlertTriangle, CheckCircle2, Info, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Subject } from "@/types/attendance";
import {
  DEFAULT_SUBJECT_CREDITS,
  GRADE_SCALE,
  maxGradePoints,
  planTargetGrades,
  type GoalPlannerMode,
  type SpiPlannerState,
} from "@/lib/academicPlanner";

interface SpiCpiTabProps {
  subjects: Subject[];
  value: SpiPlannerState;
  onChange: (next: SpiPlannerState) => void;
}

function parseNonNegative(raw: string, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function SpiCpiTab({ subjects, value, onChange }: SpiCpiTabProps) {
  const maxPts = useMemo(() => maxGradePoints(GRADE_SCALE), []);

  const plannerSubjects = useMemo(
    () =>
      subjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        credits:
          value.creditsBySubject[s.id] !== undefined
            ? value.creditsBySubject[s.id]
            : DEFAULT_SUBJECT_CREDITS,
      })),
    [subjects, value.creditsBySubject],
  );

  const plan = useMemo(
    () =>
      planTargetGrades({
        mode: value.mode,
        target: value.target,
        pastCredits: value.pastCredits,
        pastCpi: value.pastCpi,
        subjects: plannerSubjects,
        lockedGrades: value.lockedGrades,
        scale: GRADE_SCALE,
      }),
    [value, plannerSubjects],
  );

  const setMode = (mode: GoalPlannerMode) => onChange({ ...value, mode });

  const setCredit = (subjectId: string, raw: string) => {
    const trimmed = raw.trim();
    const credits = trimmed === "" ? 0 : Math.min(20, parseNonNegative(trimmed, 0));
    onChange({
      ...value,
      creditsBySubject: {
        ...value.creditsBySubject,
        [subjectId]: Math.round(credits * 10) / 10,
      },
    });
  };

  const toggleLock = (subjectId: string, suggestedCode: string | null) => {
    const nextLocked = { ...value.lockedGrades };
    if (nextLocked[subjectId]) {
      delete nextLocked[subjectId];
    } else {
      nextLocked[subjectId] = suggestedCode ?? GRADE_SCALE[0].code;
    }
    onChange({ ...value, lockedGrades: nextLocked });
  };

  const setLockedGrade = (subjectId: string, gradeCode: string) => {
    onChange({
      ...value,
      lockedGrades: {
        ...value.lockedGrades,
        [subjectId]: gradeCode,
      },
    });
  };

  const unlockAll = () => onChange({ ...value, lockedGrades: {} });

  const lockedCount = Object.keys(value.lockedGrades).length;

  return (
    <div className="space-y-3 pb-4">
      {/* Mode & Target Card */}
      <div className="glass glass-clear rounded-2xl border p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Goal Mode</h2>
            <p className="text-[11px] text-muted-foreground">
              Grade scale: {GRADE_SCALE[0].code} ({GRADE_SCALE[0].points}) – {GRADE_SCALE[GRADE_SCALE.length - 1].code} ({GRADE_SCALE[GRADE_SCALE.length - 1].points})
            </p>
          </div>
          <div className="flex rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
            {(["spi", "cpi"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "px-3 py-1 rounded-md text-xs font-semibold uppercase transition-colors",
                  value.mode === m
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className={cn("grid gap-2.5", value.mode === "cpi" ? "grid-cols-3" : "grid-cols-1")}>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              Target {value.mode.toUpperCase()}
            </label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={maxPts}
              step={0.05}
              value={value.target}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChange({
                  ...value,
                  target: Number.isFinite(n) ? Math.min(maxPts, Math.max(0, n)) : 0,
                });
              }}
              className="h-9 bg-white/[0.04] border-white/10 tabular-nums text-sm"
            />
          </div>

          {value.mode === "cpi" && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Past Credits
                </label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={1}
                  value={value.pastCredits}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      pastCredits: parseNonNegative(e.target.value, 0),
                    })
                  }
                  className="h-9 bg-white/[0.04] border-white/10 tabular-nums text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                  Current CPI
                </label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={maxPts}
                  step={0.01}
                  value={value.pastCpi}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    onChange({
                      ...value,
                      pastCpi: Number.isFinite(n) ? Math.min(maxPts, Math.max(0, n)) : 0,
                    });
                  }}
                  className="h-9 bg-white/[0.04] border-white/10 tabular-nums text-sm"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Live Result Summary Banner */}
      {plan.noGradedSubjects ? (
        <div className="glass glass-clear rounded-2xl border p-3.5 flex items-start gap-2.5 text-muted-foreground">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-primary" />
          <p className="text-xs">
            {subjects.length === 0
              ? "No enrolled subjects found yet. Add subjects in Profile to plan your grades."
              : "All subjects are set to 0 credits (audit). Assign credits above 0 to calculate SPI/CPI."}
          </p>
        </div>
      ) : (
        <div
          className={cn(
            "glass glass-clear rounded-2xl border p-3.5 space-y-2.5",
            plan.achievable
              ? "border-emerald-500/30 bg-emerald-500/[0.06]"
              : "border-amber-500/30 bg-amber-500/[0.06]",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {plan.achievable ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {plan.alreadyAchieved
                    ? "Target already secured"
                    : plan.achievable
                      ? `Target ${plan.target.toFixed(2)} ${value.mode.toUpperCase()} is achievable`
                      : `Target unreachable (short by ${plan.shortfall.toFixed(2)})`}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {!plan.achievable
                    ? `Max achievable with current locks: ${(value.mode === "cpi" ? plan.maxAchievableCpi : plan.maxAchievableSpi)?.toFixed(2) ?? "—"} ${value.mode.toUpperCase()}`
                    : plan.requiredAverageUnlockedPoints !== null && !plan.alreadyAchieved
                      ? `Needs ~${plan.requiredAverageUnlockedPoints.toFixed(2)} avg grade points across ${plan.unlockedCredits} unlocked credits`
                      : `${plan.gradedCredits} graded credits counted this semester`}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {plan.achievable ? "Projected SPI" : "Max SPI"}
              </p>
              <p className="text-lg font-bold tabular-nums leading-tight">
                {(plan.achievable ? plan.projectedSpi : plan.maxAchievableSpi)?.toFixed(2) ?? "—"}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {value.mode === "cpi"
                  ? plan.achievable
                    ? "Projected CPI"
                    : "Max CPI"
                  : "Max Possible SPI"}
              </p>
              <p className="text-lg font-bold tabular-nums leading-tight">
                {value.mode === "cpi"
                  ? (plan.achievable ? plan.projectedCpi : plan.maxAchievableCpi)?.toFixed(2) ?? "—"
                  : plan.maxAchievableSpi?.toFixed(2) ?? "—"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Enrolled Subjects Grade Distribution */}
      {subjects.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                Subjects ({plan.gradedCredits} graded cr)
              </h3>
            </div>
            {lockedCount > 0 && (
              <button
                type="button"
                onClick={unlockAll}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Unlock all ({lockedCount})
              </button>
            )}
          </div>

          <div className="space-y-2">
            {plan.grades.map((entry) => {
              const isAudit = entry.status === "audit";
              const isLocked = entry.status === "locked";
              const currentGradeCode = entry.grade?.code ?? GRADE_SCALE[0].code;

              return (
                <div
                  key={entry.subjectId}
                  className={cn(
                    "glass glass-clear rounded-xl border p-3 flex flex-col gap-2.5",
                    isLocked && "border-primary/40",
                    isAudit && "opacity-75",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{entry.name}</p>
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <span>{entry.code}</span>
                        {isAudit && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/80">
                            Audit / Non-graded
                          </span>
                        )}
                      </p>
                    </div>
                    {!isAudit && (
                      <div className="text-right shrink-0">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-lg px-2 py-0.5 text-sm font-bold tabular-nums",
                            isLocked
                              ? "bg-primary/20 text-primary"
                              : "bg-white/[0.08] text-foreground",
                          )}
                        >
                          {entry.grade?.code ?? "—"}
                        </span>
                        <p className="text-[10px] text-muted-foreground tabular-nums mt-0.5">
                          {entry.grade?.points ?? 0} pts
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <label
                        htmlFor={`credits-${entry.subjectId}`}
                        className="text-[11px] text-muted-foreground"
                      >
                        Credits
                      </label>
                      <Input
                        id={`credits-${entry.subjectId}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={20}
                        step={0.5}
                        value={entry.credits}
                        onChange={(e) => setCredit(entry.subjectId, e.target.value)}
                        className="h-8 w-16 bg-white/[0.04] border-white/10 px-2 text-xs tabular-nums"
                      />
                    </div>

                    {!isAudit && (
                      <div className="ml-auto flex items-center gap-1.5">
                        {isLocked && (
                          <Select
                            value={currentGradeCode}
                            onValueChange={(code) => setLockedGrade(entry.subjectId, code)}
                          >
                            <SelectTrigger className="h-8 w-[84px] bg-white/[0.06] border-white/15 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {GRADE_SCALE.map((g) => (
                                <SelectItem key={g.code} value={g.code}>
                                  {g.code} ({g.points})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleLock(entry.subjectId, entry.grade?.code ?? null)}
                          className={cn(
                            "glass-btn h-8 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                            isLocked ? "is-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                          )}
                          aria-label={isLocked ? `Unlock grade for ${entry.name}` : `Lock grade for ${entry.name}`}
                        >
                          {isLocked ? (
                            <>
                              <Lock className="h-3 w-3" />
                              Locked
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3 w-3" />
                              Lock
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
