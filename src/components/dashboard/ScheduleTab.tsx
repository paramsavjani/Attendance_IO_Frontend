import { format } from "date-fns";
import { BellRing, BookOpen, ChevronLeft, ChevronRight, Plus, Sun, Sunrise } from "lucide-react";
import { FinalAttendance, type OfficialStat } from "@/components/attendance/FinalAttendance";
import type { LabTutorialStats } from "@/components/dashboard/LabTutorialTab";
import { ScheduleSlotRow, type SavingState } from "@/components/dashboard/ScheduleSlotRow";
import type { ScheduleSlot } from "@/components/dashboard/scheduleUtils";
import { HomeShortcuts } from "@/components/home/HomeShortcuts";
import type { Subject } from "@/types/attendance";

type AttendanceMark = "present" | "absent" | "cancelled" | null;

interface ScheduleTabProps {
  selectedDate: Date;
  dateKey: string;
  currentHour: number;
  isSelectedToday: boolean;
  isSelectedTomorrow: boolean;
  isFutureDate: boolean;
  isBeforeStartDate: boolean;
  isSemesterOver: boolean;
  classesStartDate: Date | null;
  classesEndDate: Date | null;
  fullSchedule: ScheduleSlot[];
  firstAfternoonIndex: number;
  isLoadingAttendance: boolean;
  enrolledSubjects: Subject[];
  officialStats: OfficialStat[];
  minimumFor: (subject: Subject) => number;
  showPlacements: boolean;
  todayAttendance: Record<string, AttendanceMark>;
  labTutStats: Record<string, LabTutorialStats>;
  subjectMinAttendance: Record<string, number>;
  savingState: SavingState | null;
  deletingExtraClass: { subjectId: string; index: number } | null;
  onNavigateDate: (direction: "prev" | "next") => void;
  onOpenAddClass: () => void;
  onPlanLeave: () => void;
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

function ScheduleLoadingSkeleton() {
  return (
    <>
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="relative flex items-stretch gap-2 min-h-[80px]">
          <div className="flex flex-col items-center w-2.5 flex-shrink-0 relative ml-[1px]">
            <div className="flex-1" />
            <div className="w-2.5 h-2.5 rounded-full bg-muted-foreground/20 animate-pulse absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
            <div className="flex-1" />
          </div>
          <div className="w-9 flex-shrink-0 flex flex-col justify-center gap-1">
            <div className="h-3 w-8 bg-muted/50 rounded animate-pulse" />
            <div className="h-2 w-6 bg-muted/50 rounded animate-pulse" />
          </div>
          <div className="flex-1 py-1">
            <div className="bg-white/40 dark:bg-black/20 border border-white/20 dark:border-white/10 backdrop-blur-md rounded-xl p-2 h-full animate-pulse flex flex-col justify-between gap-1.5 shadow-sm">
              <div className="flex justify-between items-start">
                <div className="space-y-1.5 w-full">
                  <div className="h-3.5 w-24 bg-muted/50 rounded" />
                  <div className="h-2.5 w-16 bg-muted/40 rounded" />
                </div>
                <div className="h-4 w-10 bg-muted/40 rounded-full" />
              </div>
              <div className="flex gap-1.5 mt-auto">
                <div className="flex-1 h-7 bg-muted/50 rounded-lg" />
                <div className="flex-1 h-7 bg-muted/50 rounded-lg" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

export function ScheduleTab({
  selectedDate,
  dateKey,
  currentHour,
  isSelectedToday,
  isSelectedTomorrow,
  isFutureDate,
  isBeforeStartDate,
  isSemesterOver,
  classesStartDate,
  classesEndDate,
  fullSchedule,
  firstAfternoonIndex,
  isLoadingAttendance,
  enrolledSubjects,
  officialStats,
  minimumFor,
  showPlacements,
  todayAttendance,
  labTutStats,
  subjectMinAttendance,
  savingState,
  deletingExtraClass,
  onNavigateDate,
  onOpenAddClass,
  onPlanLeave,
  getAttendanceStatus,
  getSubjectAttendanceInfo,
  isSlotSaving,
  onMarkAttendance,
  onDeleteExtraClass,
  onOpenCreateNotice,
}: ScheduleTabProps) {
  return (
    <>
      <div className="flex items-center justify-between gap-1 glass rounded-full px-1 py-0.5">
        <button
          onClick={() => onNavigateDate("prev")}
          className="w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-center flex items-center gap-2 min-w-0 flex-1 justify-center">
          {isSelectedToday && <Sun className="w-3.5 h-3.5 text-warning flex-shrink-0" />}
          {isSelectedTomorrow && <Sunrise className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
          <span className="font-semibold text-sm truncate">
            {isSelectedToday ? "Today" : isSelectedTomorrow ? "Tomorrow" : format(selectedDate, "EEE, MMM d")}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button
            onClick={() => onNavigateDate("next")}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-muted/50"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {!isBeforeStartDate && (
            <>
              <button
                onClick={() => onOpenCreateNotice(null)}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 active:scale-[0.95] transition-all"
                title="Urgent notice for class"
                aria-label="Urgent notice for class"
              >
                <BellRing className="w-4 h-4 stroke-[2.25]" />
              </button>
              <button
                onClick={onOpenAddClass}
                className="h-9 pl-2.5 pr-3 rounded-full flex items-center gap-1.5 glass-btn text-white border active:scale-[0.98] transition-all font-medium text-xs"
                title="Add a class"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Add class</span>
              </button>
            </>
          )}
        </div>
      </div>

      <HomeShortcuts onPlanLeave={onPlanLeave} showPlacements={showPlacements} />

      {/* Compact Notices */}
      {isBeforeStartDate && (
        <div className="text-center py-12">
          <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
            <Sun className="w-6 h-6 text-muted-foreground/50" />
          </div>
          <p className="font-medium text-sm text-muted-foreground">Enjoy vacation</p>
          <p className="text-xs text-muted-foreground/70 mt-0.5">
            Classes start on {classesStartDate ? format(classesStartDate, "MMM d, yyyy") : ""}
          </p>
        </div>
      )}

      {!isBeforeStartDate && fullSchedule.length === 0 && isSemesterOver && officialStats.length > 0 && (
        <FinalAttendance subjects={enrolledSubjects} stats={officialStats} minFor={minimumFor} />
      )}

      {!isBeforeStartDate && fullSchedule.length === 0 && !(isSemesterOver && officialStats.length > 0) && (
        <div className="text-center py-12">
          <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
            <BookOpen className="w-6 h-6 text-muted-foreground/50" />
          </div>
          <p className="font-medium text-sm text-muted-foreground">{isSemesterOver ? "Semester's over" : "No classes"}</p>
          <p className="text-xs text-muted-foreground/70 mt-0.5">
            {isSemesterOver && classesEndDate
              ? `Last class was ${format(classesEndDate, "MMM d")}. All the best for your exams!`
              : "Enjoy your day off!"}
          </p>
        </div>
      )}

      {/* Timeline Schedule - matching timetable structure */}
      {!isBeforeStartDate && fullSchedule.length > 0 && (
        <div className="relative">
          {/* Vertical line */}
          <div className="absolute left-[5px] top-4 bottom-4 w-[2px] bg-border rounded-full" />

          <div className="space-y-0">
            {isLoadingAttendance ? (
              <ScheduleLoadingSkeleton />
            ) : (
              fullSchedule.map((slot, index) => (
                <ScheduleSlotRow
                  key={index}
                  slot={slot}
                  index={index}
                  prevSlot={fullSchedule[index - 1]}
                  nextSlot={fullSchedule[index + 1]}
                  showAfternoonDivider={firstAfternoonIndex > 0 && index === firstAfternoonIndex}
                  dateKey={dateKey}
                  isSelectedToday={isSelectedToday}
                  currentHour={currentHour}
                  isFutureDate={isFutureDate}
                  todayAttendance={todayAttendance}
                  labTutStats={labTutStats}
                  subjectMinAttendance={subjectMinAttendance}
                  savingState={savingState}
                  deletingExtraClass={deletingExtraClass}
                  getAttendanceStatus={getAttendanceStatus}
                  getSubjectAttendanceInfo={getSubjectAttendanceInfo}
                  isSlotSaving={isSlotSaving}
                  onMarkAttendance={onMarkAttendance}
                  onDeleteExtraClass={onDeleteExtraClass}
                  onOpenCreateNotice={onOpenCreateNotice}
                />
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
