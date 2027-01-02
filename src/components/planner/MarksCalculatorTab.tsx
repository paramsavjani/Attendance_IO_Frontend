import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, Target, Trash2 } from "lucide-react";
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
  DEFAULT_MARKS_COMPONENTS,
  GRADE_SCALE,
  calculateMarksProjection,
  findGradeByCode,
  type MarksComponent,
  type SubjectMarksState,
} from "@/lib/academicPlanner";

interface MarksCalculatorTabProps {
  subjects: Subject[];
  marksBySubject: Record<string, SubjectMarksState>;
  onChangeSubject: (subjectId: string, next: SubjectMarksState) => void;
}

const DEFAULT_FALLBACK_SUBJECT_ID = "general";

function defaultSubjectState(): SubjectMarksState {
  return {
    components: DEFAULT_MARKS_COMPONENTS.map((c) => ({ ...c })),
    targetPercent: 80,
    targetGradeCode: "AB",
  };
}

export function MarksCalculatorTab({
  subjects,
  marksBySubject,
  onChangeSubject,
}: MarksCalculatorTabProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => subjects[0]?.id ?? DEFAULT_FALLBACK_SUBJECT_ID,
  );

  const activeSubjectId =
    subjects.length === 0
      ? DEFAULT_FALLBACK_SUBJECT_ID
      : subjects.some((s) => s.id === selectedSubjectId)
        ? selectedSubjectId
        : subjects[0].id;

  const subjectState = marksBySubject[activeSubjectId] ?? defaultSubjectState();

  const projection = useMemo(
    () => calculateMarksProjection(subjectState.components, subjectState.targetPercent),
    [subjectState.components, subjectState.targetPercent],
  );

  const updateComponents = (nextComponents: MarksComponent[]) => {
    onChangeSubject(activeSubjectId, {
      ...subjectState,
      components: nextComponents,
    });
  };

  const updateComponent = (id: string, patch: Partial<MarksComponent>) => {
    updateComponents(
      subjectState.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  };

  const setTargetComponent = (id: string) => {
    updateComponents(
      subjectState.components.map((c) => ({
        ...c,
        isTarget: c.id === id,
        scoredMarks: c.id === id ? null : c.scoredMarks,
      })),
    );
  };

  const addComponent = () => {
    const newComp: MarksComponent = {
      id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: "Assignment",
      weight: 0,
      maxMarks: 20,
      scoredMarks: null,
      isTarget: false,
    };
    updateComponents([...subjectState.components, newComp]);
  };

  const removeComponent = (id: string) => {
    if (subjectState.components.length <= 1) return;
    const filtered = subjectState.components.filter((c) => c.id !== id);
    if (!filtered.some((c) => c.isTarget)) {
      filtered[filtered.length - 1] = { ...filtered[filtered.length - 1], isTarget: true };
    }
    updateComponents(filtered);
  };

  const selectTargetGrade = (code: string) => {
    if (code === "custom") {
      onChangeSubject(activeSubjectId, { ...subjectState, targetGradeCode: null });
      return;
    }
    const g = findGradeByCode(code, GRADE_SCALE);
    if (!g) return;
    onChangeSubject(activeSubjectId, {
      ...subjectState,
      targetGradeCode: g.code,
      targetPercent: g.minPercent,
    });
  };

  const setCustomTargetPercent = (raw: string) => {
    const n = Number(raw);
    onChangeSubject(activeSubjectId, {
      ...subjectState,
      targetGradeCode: null,
      targetPercent: Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0,
    });
  };

  return (
    <div className="space-y-3 pb-4">
      {/* Subject & Target Selector */}
      <div className="glass glass-clear rounded-2xl border p-3.5 space-y-3">
        {subjects.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              Subject
            </label>
            <Select value={activeSubjectId} onValueChange={setSelectedSubjectId}>
              <SelectTrigger className="h-9 bg-white/[0.04] border-white/10 text-sm">
                <SelectValue placeholder="Choose a subject" />
              </SelectTrigger>
              <SelectContent>
                {subjects.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              Target Grade
            </label>
            <Select
              value={subjectState.targetGradeCode ?? "custom"}
              onValueChange={selectTargetGrade}
            >
              <SelectTrigger className="h-9 bg-white/[0.04] border-white/10 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GRADE_SCALE.filter((g) => g.minPercent > 0).map((g) => (
                  <SelectItem key={g.code} value={g.code}>
                    {g.code} ({g.minPercent}%)
                  </SelectItem>
                ))}
                <SelectItem value="custom">Custom %</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              Target Total %
            </label>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step={0.5}
              value={subjectState.targetPercent}
              onChange={(e) => setCustomTargetPercent(e.target.value)}
              className="h-9 bg-white/[0.04] border-white/10 tabular-nums text-sm"
            />
          </div>
        </div>
      </div>

      {/* End-Sem Result Card */}
      <div
        className={cn(
          "glass glass-clear rounded-2xl border p-3.5 space-y-2",
          projection.status === "achieved" || projection.status === "achievable"
            ? "border-emerald-500/30 bg-emerald-500/[0.06]"
            : projection.status === "invalid_weights"
              ? "border-rose-500/30 bg-rose-500/[0.06]"
              : "border-amber-500/30 bg-amber-500/[0.06]",
        )}
      >
        <div className="flex items-start gap-2">
          {projection.status === "achieved" || projection.status === "achievable" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle
              className={cn(
                "h-4 w-4 shrink-0 mt-0.5",
                projection.status === "invalid_weights" ? "text-rose-400" : "text-amber-400",
              )}
            />
          )}
          <div className="min-w-0 flex-1">
            {projection.status === "invalid_weights" ? (
              <>
                <p className="text-sm font-semibold">
                  Weights sum to {projection.totalWeight}% (must be 100%)
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Adjust component weights below so they total 100%.
                </p>
              </>
            ) : projection.status === "achieved" ? (
              <>
                <p className="text-sm font-semibold">
                  Already secured {projection.earnedWeighted.toFixed(1)}%
                </p>
                <p className="text-[11px] text-muted-foreground">
                  You need 0 marks in {projection.targetComponent?.name ?? "End-Sem"} to hit{" "}
                  {projection.targetTotalPercent}%.
                </p>
              </>
            ) : projection.status === "impossible" ? (
              <>
                <p className="text-sm font-semibold">
                  Need{" "}
                  {projection.neededRawMarks !== null
                    ? `${projection.neededRawMarks.toFixed(1)} / ${projection.targetComponent?.maxMarks}`
                    : `${projection.neededPercentInTarget?.toFixed(1) ?? "—"}%`}{" "}
                  in {projection.targetComponent?.name ?? "End-Sem"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Max possible with current marks: {projection.maxPossibleTotalPercent.toFixed(1)}%
                  {projection.pendingOtherWeight > 0 &&
                    ` (${projection.maxWithPendingTotalPercent.toFixed(1)}% if blank components score 100%)`}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">
                  Need{" "}
                  <span className="tabular-nums text-emerald-300">
                    {projection.neededRawMarks?.toFixed(1)} / {projection.targetComponent?.maxMarks}
                  </span>{" "}
                  in {projection.targetComponent?.name ?? "End-Sem"}
                </p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  That&apos;s {projection.neededPercentInTarget?.toFixed(1)}% of{" "}
                  {projection.targetComponent?.name} · Secured so far:{" "}
                  {projection.earnedWeighted.toFixed(1)}% / {projection.scoredWeight}%
                </p>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="rounded-xl border border-white/10 bg-black/20 px-2.5 py-1.5">
            <p className="text-[10px] text-muted-foreground">Secured</p>
            <p className="text-sm font-bold tabular-nums">
              {projection.earnedWeighted.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-2.5 py-1.5">
            <p className="text-[10px] text-muted-foreground">Weight Left</p>
            <p className="text-sm font-bold tabular-nums">
              {(
                (projection.targetComponent?.weight ?? 0) + projection.pendingOtherWeight
              ).toFixed(0)}
              %
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-2.5 py-1.5">
            <p className="text-[10px] text-muted-foreground">Max Total</p>
            <p className="text-sm font-bold tabular-nums">
              {projection.maxPossibleTotalPercent.toFixed(1)}%
            </p>
          </div>
        </div>
      </div>

      {/* Custom Assessment Components */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Components ({projection.totalWeight}% / 100%)
          </h3>
          <button
            type="button"
            onClick={addComponent}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Add component
          </button>
        </div>

        <div className="space-y-2">
          {subjectState.components.map((comp) => {
            const isTarget = projection.targetComponent?.id === comp.id;

            return (
              <div
                key={comp.id}
                className={cn(
                  "glass glass-clear rounded-xl border p-3 space-y-2.5",
                  isTarget && "border-primary/40",
                )}
              >
                <div className="flex items-center gap-2">
                  <Input
                    type="text"
                    value={comp.name}
                    onChange={(e) => updateComponent(comp.id, { name: e.target.value })}
                    placeholder="Component name"
                    className="h-8 flex-1 bg-white/[0.04] border-white/10 text-xs font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setTargetComponent(comp.id)}
                    className={cn(
                      "glass-btn h-8 px-2 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 shrink-0",
                      isTarget
                        ? "is-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Solve required marks for this component"
                  >
                    <Target className="h-3 w-3" />
                    {isTarget ? "Target" : "Solve"}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeComponent(comp.id)}
                    disabled={subjectState.components.length <= 1}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-30"
                    aria-label={`Remove ${comp.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[10px] text-muted-foreground">
                      Weight %
                    </label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step={1}
                      value={comp.weight}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        updateComponent(comp.id, {
                          weight: Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0,
                        });
                      }}
                      className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-muted-foreground">
                      Max Marks
                    </label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min={1}
                      step={1}
                      value={comp.maxMarks}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        updateComponent(comp.id, {
                          maxMarks: Number.isFinite(n) && n > 0 ? n : 1,
                        });
                      }}
                      className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-muted-foreground">
                      Scored
                    </label>
                    {isTarget ? (
                      <div className="h-8 rounded-md border border-dashed border-primary/40 bg-primary/10 px-2 flex items-center text-xs font-semibold text-primary tabular-nums">
                        {projection.neededRawMarks !== null
                          ? projection.neededRawMarks.toFixed(1)
                          : "—"}
                      </div>
                    ) : (
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={0.5}
                        placeholder="—"
                        value={comp.scoredMarks ?? ""}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === "") {
                            updateComponent(comp.id, { scoredMarks: null });
                            return;
                          }
                          const n = Number(raw);
                          updateComponent(comp.id, {
                            scoredMarks: Number.isFinite(n) && n >= 0 ? n : null,
                          });
                        }}
                        className="h-8 bg-white/[0.04] border-white/10 text-xs tabular-nums"
                      />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
