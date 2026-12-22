import { Fragment } from "react";
import { Ban, BellRing, Check, GraduationCap, Laptop, Loader2, Trash2, X } from "lucide-react";
import type { Subject } from "@/types/attendance";
import type { LabTutorialStats } from "@/components/dashboard/LabTutorialTab";
import {
  formatTime,
  slotEndTime,
  slotStartTime,
  timeToMinutes,
  type ScheduleSlot,
} from "@/components/dashboard/scheduleUtils";
import { cn } from "@/lib/utils";

type AttendanceMark = "present" | "absent" | "cancelled" | null;

export interface SavingState {
  subjectId: string;
  timeSlot?: number | null;
  startTime?: string;
  endTime?: string;
  action?: "present" | "absent" | "cancelled";
  extraClassIndex?: number;
}

interface ScheduleSlotRowProps {
  slot: ScheduleSlot;
  index: number;
  prevSlot?: ScheduleSlot;
  nextSlot?: ScheduleSlot;
  showAfternoonDivider: boolean;
  dateKey: string;
  isSelectedToday: boolean;
  currentHour: number;
  isFutureDate: boolean;
  todayAttendance: Record<string, AttendanceMark>;
  labTutStats: Record<string, LabTutorialStats>;
  subjectMinAttendance: Record<string, number>;
  savingState: SavingState | null;
  deletingExtraClass: { subjectId: string; index: number } | null;
  getAttendanceStatus: (
    subjectId: string,
    slotIndex?: number | null,
    startTime?: string,
    endTime?: string,
    isCustom?: boolean,
  ) => AttendanceMark;
  getSubjectAttendanceInfo: (subjectId: string) => {
    percent: number;
    needsAttention: boolean;
    minRequired: number;
  };
  isSlotSaving: (
    subjectId: string,
    slotIndex?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number,
  ) => boolean;
  onMarkAttendance: (
    index: number,
    subjectId: string,
    status: "present" | "absent" | "cancelled",
    timeSlot?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number,
  ) => void;
  onDeleteExtraClass: (subjectId: string, listIndex: number, extraClassIndexForKey: number) => void;
  onOpenCreateNotice: (subject: Subject | null) => void;
}

export function ScheduleSlotRow({
  slot,
  index,
  prevSlot,
  nextSlot,
  showAfternoonDivider,
  dateKey,
  isSelectedToday,
  currentHour,
  isFutureDate,
  todayAttendance,
  labTutStats,
  subjectMinAttendance,
  savingState,
  deletingExtraClass,
  getAttendanceStatus,
  getSubjectAttendanceInfo,
  isSlotSaving,
  onMarkAttendance,
  onDeleteExtraClass,
  onOpenCreateNotice,
}: ScheduleSlotRowProps) {
  const timeStart = slotStartTime(slot);
  const timeEnd = slotEndTime(slot);
  const startHour = timeStart ? parseInt(timeStart.split(":")[0]) : null;
  const isCurrent = isSelectedToday && startHour !== null && startHour === currentHour;
  const isExtraClass = slot.isExtraClass === true;
  // Position in the extra classes list (for deletion). Read from the slot
  // itself so it stays correct even though fullSchedule is trimmed for display.
  const extraClassIndex = isExtraClass ? (slot.extraListIndex ?? -1) : -1;

  const afternoonDivider = showAfternoonDivider ? (
    <div className="relative flex items-center gap-2 py-1.5 pl-[1px]">
      <div className="w-2.5 flex-shrink-0 flex justify-center">
        <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40" />
      </div>
      <span className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground/60">Afternoon</span>
      <div className="flex-1 h-px bg-border" />
    </div>
  ) : null;

  if (!slot.subject) {
    // Free gap (consecutive free slots are merged in fullSchedule). Measure the break
    // from the previous class's real end to the next class's real start (custom slots
    // included), rounded to the nearest half hour, and size the row to match.
    const fromMin = prevSlot?.subject && slotEndTime(prevSlot) ? timeToMinutes(slotEndTime(prevSlot)) : timeToMinutes(timeStart);
    const toMinEnd = nextSlot?.subject && slotStartTime(nextSlot) ? timeToMinutes(slotStartTime(nextSlot)) : timeToMinutes(timeEnd);
    const gapMin = Math.max(0, toMinEnd - fromMin);
    const gapHours = Math.round(gapMin / 30) / 2; // nearest 0.5 h
    const gapLabel = gapHours >= 1
      ? `${gapHours} ${gapHours === 1 ? "hr" : "hrs"}`
      : `${Math.max(5, Math.round(gapMin / 5) * 5)} min`;
    // 30 min -> ~38px, 1 h -> ~50px, 2 h -> ~74px, capped so a whole free afternoon can't swallow the screen.
    const gapHeight = Math.round(Math.min(96, 26 + gapMin * 0.4));

    return (
      <Fragment>
        {afternoonDivider}
        <div className="relative flex items-center gap-2" style={{ minHeight: gapHeight }}>
          <div className="flex items-center justify-center w-2.5 flex-shrink-0 ml-[1px]">
            <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 ring-2 ring-background" />
          </div>
          <div className="w-9 flex-shrink-0" />
          <div className="flex-1 min-w-0 flex items-baseline gap-1.5">
            <span className="text-sm font-semibold text-muted-foreground/80 tabular-nums">{gapLabel}</span>
            <span className="text-[11px] text-muted-foreground/60">free</span>
          </div>
        </div>
      </Fragment>
    );
  }

  // Get attendance status: extra classes use date-subjectId-extra-{index} (match normalized keys from API)
  const extraKey = `${dateKey}-${String(slot.subject.id)}-extra-${slot.extraClassIndex}`;
  const status = isExtraClass
    ? (todayAttendance[extraKey] ?? todayAttendance[`${dateKey}-${String(slot.subject.id)}`] ?? null)
    : getAttendanceStatus(
      slot.subject.id,
      slot.slotIndex,
      slot.startTime,
      slot.endTime,
      slot.isCustom,
    );

  // For lab/tutorial slots, use lab/tut specific stats; otherwise use overall stats
  let percent = 0;
  let needsAttention = false;
  if (slot.type === "lab" || slot.type === "tutorial") {
    const labTutStat = labTutStats[slot.subject.id];
    if (labTutStat) {
      percent = labTutStat.percentage || 0;
      const minRequired = subjectMinAttendance[slot.subject.id] ?? slot.subject.minimumCriteria ?? 75;
      needsAttention = percent < minRequired;
    } else {
      const { percent: overallPercent, needsAttention: overallNeedsAttention } = getSubjectAttendanceInfo(slot.subject.id);
      percent = overallPercent;
      needsAttention = overallNeedsAttention;
    }
  } else {
    const { percent: overallPercent, needsAttention: overallNeedsAttention } = getSubjectAttendanceInfo(slot.subject.id);
    percent = overallPercent;
    needsAttention = overallNeedsAttention;
  }

  const isSaving = isSlotSaving(
    slot.subject.id,
    slot.slotIndex,
    slot.startTime,
    slot.endTime,
    isExtraClass,
    isExtraClass ? slot.extraClassIndex : undefined,
  );
  const isDeletingThisExtra =
    deletingExtraClass?.subjectId === slot.subject.id && deletingExtraClass?.index === extraClassIndex;

  return (
    <Fragment>
      {afternoonDivider}
      <div className="relative flex items-stretch gap-2 min-h-[64px] transition-all duration-300">
        {/* Dot */}
        <div className="flex flex-col items-center w-2.5 flex-shrink-0 relative ml-[1px]">
          <div className="flex-1" />
          <div
            className={cn(
              "flex-shrink-0 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 transition-all",
              status === "present" ? "w-2.5 h-2.5 rounded-full bg-emerald-500" :
                status === "absent" ? "w-2.5 h-2.5 rounded-full bg-destructive" :
                  status === "cancelled" ? "w-2.5 h-2.5 rounded-full bg-muted-foreground" :
                    isCurrent ? "w-3 h-3 rounded-full bg-primary" :
                      "w-2.5 h-2.5 rounded-full bg-neutral-500",
            )}
          />
          <div className="flex-1" />
        </div>

        {/* Time */}
        <div className="w-9 flex-shrink-0 flex flex-col justify-center">
          {isExtraClass ? (
            <p className="text-[9px] text-muted-foreground/70 italic">Extra</p>
          ) : (
            <>
              <p className={cn(
                "text-xs font-semibold leading-none transition-colors",
                isCurrent && "text-primary",
              )}>{formatTime(timeStart)}</p>
              <p className="text-[9px] text-muted-foreground">{formatTime(timeEnd)}</p>
              {slot.isCustom && (
                <p className="text-[8px] text-warning mt-0.5">Custom</p>
              )}
            </>
          )}
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 py-1 relative">
          <div className={cn(
            "bg-card rounded-lg p-2 h-full transition-all relative overflow-hidden",
            status === "cancelled"
              ? "border border-dashed border-muted-foreground/30 bg-muted/30"
              : isCurrent
                ? "border-2 border-primary/50 shadow-[0_0_20px_rgba(99,102,241,0.15)]"
                : needsAttention
                  ? "border border-red-500/30 bg-gradient-to-br from-red-500/5 to-transparent shadow-[0_4px_20px_-4px_rgba(239,68,68,0.1)] relative group"
                  : "border border-border",
          )}>
            {/* Subject info */}
            <div className={cn(
              "flex items-start justify-between gap-1.5 mb-1.5",
              status === "cancelled" && "opacity-50",
            )}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <p className={cn(
                    "text-xs font-medium truncate",
                    status === "cancelled" && "line-through decoration-muted-foreground/50",
                  )}>{slot.subject.name}</p>
                  {slot.type === "lab" && (
                    <div className="px-1.5 py-0.5 rounded-md bg-blue-500/20 border border-blue-500/30 flex items-center gap-0.5 flex-shrink-0">
                      <Laptop className="w-2.5 h-2.5 text-blue-400" />
                      <span className="text-[9px] font-medium text-blue-400">Lab</span>
                    </div>
                  )}
                  {slot.type === "tutorial" && (
                    <div className="px-1.5 py-0.5 rounded-md bg-purple-500/20 border border-purple-500/30 flex items-center gap-0.5 flex-shrink-0">
                      <GraduationCap className="w-2.5 h-2.5 text-purple-400" />
                      <span className="text-[9px] font-medium text-purple-400">Tut</span>
                    </div>
                  )}
                </div>
                <p className="text-[10px] text-muted-foreground leading-tight">
                  {slot.isCustom && (slot.type === "lab" || slot.type === "tutorial")
                    ? (slot.location || slot.subject.code)
                    : (slot.location || slot.subject.classroomLocation || slot.subject.lecturePlace || slot.subject.code)}
                </p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenCreateNotice(slot.subject);
                  }}
                  className="w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 active:scale-[0.92] transition-all"
                  title="Notify class about this lecture"
                  aria-label={`Notify class about ${slot.subject.name}`}
                >
                  <BellRing className="w-3.5 h-3.5" />
                </button>
                {status === "cancelled" ? (
                  <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-muted-foreground/10 flex-shrink-0">
                    <Ban className="w-2.5 h-2.5 text-muted-foreground" />
                    <span className="text-[10px] font-medium text-muted-foreground">Cancelled</span>
                  </div>
                ) : (
                  <div className={cn(
                    "flex items-center gap-0.5 px-1.5 py-0.5 rounded-full flex-shrink-0",
                    needsAttention
                      ? "bg-gradient-to-r from-destructive/15 to-orange-500/15"
                      : percent >= 85
                        ? "bg-gradient-to-r from-emerald-500/15 to-green-500/15"
                        : "bg-gradient-to-r from-primary/10 to-blue-500/10",
                  )}>
                    <span className={cn(
                      "text-xs font-bold tabular-nums",
                      needsAttention
                        ? "text-destructive"
                        : percent >= 85
                          ? "text-emerald-600"
                          : "text-primary",
                    )}>
                      {Math.round(percent)}%
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => onMarkAttendance(
                  index,
                  slot.subject!.id,
                  "present",
                  isExtraClass ? null : slot.slotIndex,
                  isExtraClass ? undefined : slot.startTime,
                  isExtraClass ? undefined : slot.endTime,
                  isExtraClass,
                  isExtraClass ? slot.extraClassIndex : undefined,
                )}
                disabled={isSaving || isFutureDate}
                className={cn(
                  "flex-1 h-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center gap-0.5",
                  status === "present"
                    ? "bg-emerald-500 text-white"
                    : "bg-secondary disabled:opacity-40",
                )}
              >
                {isSaving && savingState?.action === "present" ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <Check className="w-2.5 h-2.5" />
                )}
                Present
              </button>
              <button
                onClick={() => onMarkAttendance(
                  index,
                  slot.subject!.id,
                  "absent",
                  isExtraClass ? null : slot.slotIndex,
                  isExtraClass ? undefined : slot.startTime,
                  isExtraClass ? undefined : slot.endTime,
                  isExtraClass,
                  isExtraClass ? slot.extraClassIndex : undefined,
                )}
                disabled={isSaving}
                className={cn(
                  "flex-1 h-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center gap-0.5",
                  status === "absent"
                    ? "bg-destructive text-white"
                    : "bg-secondary disabled:opacity-40",
                )}
              >
                {isSaving && savingState?.action === "absent" ? (
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                ) : (
                  <X className="w-2.5 h-2.5" />
                )}
                Absent
              </button>
              {isExtraClass ? (
                <button
                  onClick={() => onDeleteExtraClass(slot.subject!.id, extraClassIndex, slot.extraClassIndex!)}
                  disabled={isDeletingThisExtra}
                  className={cn(
                    "h-7 w-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center",
                    "bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20",
                    isDeletingThisExtra && "opacity-50",
                  )}
                  title="Delete Extra Class"
                >
                  {isDeletingThisExtra ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-2.5 h-2.5" />
                  )}
                </button>
              ) : (
                <button
                  onClick={() => onMarkAttendance(
                    index,
                    slot.subject!.id,
                    "cancelled",
                    slot.slotIndex,
                    slot.startTime,
                    slot.endTime,
                    false,
                  )}
                  disabled={isSaving}
                  className={cn(
                    "h-7 w-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center",
                    status === "cancelled"
                      ? "bg-muted-foreground text-white"
                      : "bg-secondary",
                  )}
                  title="Cancelled"
                >
                  {isSaving && savingState?.action === "cancelled" ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  ) : (
                    <Ban className="w-2.5 h-2.5" />
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </Fragment>
  );
}
