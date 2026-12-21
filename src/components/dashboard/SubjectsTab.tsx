import { BookOpen, ChevronRight, Info, Loader2, Plane, ShieldCheck } from "lucide-react";
import { SubjectCard } from "@/components/attendance/SubjectCard";
import type { OfficialStat } from "@/components/attendance/FinalAttendance";
import { GlassSegmentedControl, type GlassSegment } from "@/components/subject-analysis/GlassSegmentedControl";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Subject } from "@/types/attendance";

const ATTENDANCE_SOURCES: GlassSegment<"total" | "official">[] = [
  { value: "total", label: "My tracking" },
  { value: "official", label: "Institute", icon: ShieldCheck },
];

export interface SubjectAttendanceStat {
  subjectId: string;
  present: number;
  absent: number;
  total: number;
  totalUntilEndDate?: number;
  percentage?: number;
  classesNeeded?: number;
  bunkableClasses?: number;
}

interface SubjectsTabProps {
  enrolledSubjects: Subject[];
  subjectsAttendanceView: "total" | "official";
  onViewChange: (view: "total" | "official") => void;
  subjectStatsToday: Record<string, SubjectAttendanceStat>;
  subjectMinAttendance: Record<string, number>;
  onMinChange: (subjectId: string, value: number) => void;
  officialBySubjectId: Map<string, OfficialStat>;
  officialCutoffDate: string | null;
  isLoadingOfficial: boolean;
  trackingCutoffLabel: string | null;
  instituteCutoffLabel: string | null;
  onPlanLeave: () => void;
}

function AttendanceInfoPopover({
  trackingCutoffLabel,
  instituteCutoffLabel,
}: {
  trackingCutoffLabel: string | null;
  instituteCutoffLabel: string | null;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="glass-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-muted-foreground transition-colors"
          aria-label="How subject attendance is calculated"
        >
          <Info className="w-4 h-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[min(calc(100vw-2rem),20rem)] p-3.5 text-left rounded-xl border-border/80 shadow-lg z-50"
        align="end"
        sideOffset={6}
      >
        <p className="text-xs font-semibold text-foreground mb-3">How these numbers work</p>
        <div className="space-y-3.5">
          <div>
            <p className="text-[11px] font-bold text-foreground uppercase tracking-wide mb-1.5">
              My tracking
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {trackingCutoffLabel ? (
                <>
                  Your total follows your college&apos;s official lecture record{" "}
                  <span className="font-medium text-foreground">through {trackingCutoffLabel}</span>
                  . After that, we add only the regular lectures you mark in this app
                  (present / absent / cancelled). Lab &amp; tutorial hours are counted in the{" "}
                  <span className="font-medium text-foreground">Lab &amp; Tut</span> tab.
                </>
              ) : (
                <>
                  When your college publishes official lecture totals, we use them as a baseline
                  up to their cutoff date, then add what you mark here. There&apos;s no institute
                  cutoff on file yet—so right now these totals are driven mainly by your own marks
                  and timetable.
                </>
              )}
            </p>
          </div>
          <div className="h-px bg-border/60" />
          <div>
            <p className="text-[11px] font-bold text-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              Institute official
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {instituteCutoffLabel ? (
                <>
                  This is exactly what your institute uploaded—frozen through{" "}
                  <span className="font-medium text-foreground">{instituteCutoffLabel}</span>
                  . It won&apos;t change when you mark attendance in the app; switch to{" "}
                  <span className="font-medium text-foreground">My tracking</span> to see your
                  blended total.
                </>
              ) : (
                <>
                  Pure institute figures per subject. Open this tab once to load the latest batch;
                  when your college provides a cutoff, it also appears in the blue banner above
                  the list.
                </>
              )}
            </p>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function SubjectsTab({
  enrolledSubjects,
  subjectsAttendanceView,
  onViewChange,
  subjectStatsToday,
  subjectMinAttendance,
  onMinChange,
  officialBySubjectId,
  officialCutoffDate,
  isLoadingOfficial,
  trackingCutoffLabel,
  instituteCutoffLabel,
  onPlanLeave,
}: SubjectsTabProps) {
  if (enrolledSubjects.length === 0) {
    return (
      <div className="text-center py-12">
        <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
          <BookOpen className="w-6 h-6 text-muted-foreground/50" />
        </div>
        <p className="font-medium text-sm text-muted-foreground">No subjects enrolled</p>
        <p className="text-xs text-muted-foreground/70 mt-0.5">Enroll in subjects to see them here</p>
      </div>
    );
  }

  return (
    <>
      <div className="sticky top-0 z-10 pt-2 pb-2 mb-2 bg-background/90 dark:bg-background/85 backdrop-blur-md border-b border-border/40">
        <div className="flex items-center gap-2">
          <GlassSegmentedControl
            label="Attendance source"
            segments={ATTENDANCE_SOURCES}
            value={subjectsAttendanceView}
            onChange={onViewChange}
            className="min-w-0 flex-1"
          />
          <AttendanceInfoPopover
            trackingCutoffLabel={trackingCutoffLabel}
            instituteCutoffLabel={instituteCutoffLabel}
          />
        </div>
      </div>

      <button
        type="button"
        onClick={onPlanLeave}
        className="w-full flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2.5 text-left transition-colors active:bg-muted/60"
      >
        <span className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
          <Plane className="w-4 h-4 text-primary" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Plan a leave</span>
          <span className="block text-[11px] text-muted-foreground truncate">See how days off change each subject</span>
        </span>
        <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0" />
      </button>

      {subjectsAttendanceView === "total" ? (
        enrolledSubjects.map((subject) => {
          const stats = subjectStatsToday[subject.id] || {
            subjectId: subject.id,
            present: 0,
            absent: 0,
            total: 0,
          };
          const minRequired = subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75;

          return (
            <SubjectCard
              key={subject.id}
              name={subject.name}
              lecturePlace={subject.lecturePlace}
              classroomLocation={subject.classroomLocation}
              color={subject.color}
              present={stats.present}
              absent={stats.absent}
              total={stats.total}
              totalUntilEndDate={stats.totalUntilEndDate}
              minRequired={minRequired}
              percentage={stats.percentage}
              classesNeeded={stats.classesNeeded}
              bunkableClasses={stats.bunkableClasses}
              onMinChange={(val) => onMinChange(subject.id, val)}
            />
          );
        })
      ) : (
        <>
          {officialCutoffDate && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-blue-500/10 border border-blue-500/20 mb-2">
              <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-700 dark:text-blue-300">
                  Official data cutoff
                </p>
                <p className="text-[11px] text-blue-600/90 dark:text-blue-400/90 mt-0.5">
                  Institute numbers are shown through{" "}
                  <span className="font-medium">{officialCutoffDate}</span>
                </p>
              </div>
            </div>
          )}
          {isLoadingOfficial ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3 text-muted-foreground">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm">Loading institute attendance…</p>
            </div>
          ) : (
            <div className="space-y-2">
              {enrolledSubjects.map((subject) => {
                const stat = officialBySubjectId.get(subject.id);
                const minRequired =
                  subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75;

                if (!stat) {
                  return (
                    <SubjectCard
                      key={subject.id}
                      noInstituteAttendance
                      name={subject.name}
                      code={subject.code}
                      lecturePlace={subject.lecturePlace}
                      classroomLocation={subject.classroomLocation}
                      color={subject.color}
                      present={0}
                      absent={0}
                      total={0}
                      minRequired={minRequired}
                      hideBunkableInfo
                    />
                  );
                }

                const percentage =
                  stat.percentage || (stat.total > 0 ? (stat.present * 100) / stat.total : 0);

                return (
                  <SubjectCard
                    key={subject.id}
                    name={subject.name}
                    code={subject.code}
                    lecturePlace={subject.lecturePlace}
                    classroomLocation={subject.classroomLocation}
                    color={subject.color}
                    present={stat.present}
                    absent={stat.absent}
                    total={stat.total}
                    minRequired={minRequired}
                    percentage={percentage}
                    hideBunkableInfo
                  />
                );
              })}
            </div>
          )}
        </>
      )}
    </>
  );
}
