import { BookOpen, Loader2 } from "lucide-react";
import { SubjectCard } from "@/components/attendance/SubjectCard";
import type { Subject, TimetableSlot } from "@/types/attendance";

export interface LabTutorialStats {
  subjectId: string;
  present: number;
  absent: number;
  total: number;
  totalUntilEndDate: number;
  percentage: number;
  classesNeeded: number;
  bunkableClasses: number;
}

interface LabTutorialTabProps {
  enrolledSubjects: Subject[];
  labTimetable: TimetableSlot[];
  tutorialTimetable: TimetableSlot[];
  labTutStats: Record<string, LabTutorialStats>;
  subjectMinAttendance: Record<string, number>;
  isLoading: boolean;
  onMinChange: (subjectId: string, value: number) => void;
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="text-center py-12">
      <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
        <BookOpen className="w-6 h-6 text-muted-foreground/50" />
      </div>
      <p className="font-medium text-sm text-muted-foreground">{title}</p>
      <p className="text-xs text-muted-foreground/70 mt-0.5">{description}</p>
    </div>
  );
}

export function LabTutorialTab({
  enrolledSubjects,
  labTimetable,
  tutorialTimetable,
  labTutStats,
  subjectMinAttendance,
  isLoading,
  onMinChange,
}: LabTutorialTabProps) {
  if (enrolledSubjects.length === 0) {
    return <EmptyState title="No subjects enrolled" description="Enroll in subjects to see them here" />;
  }

  if (isLoading) {
    return (
      <div className="text-center py-12">
        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading lab & tutorial stats...</p>
      </div>
    );
  }

  const subjectsWithLabTut = enrolledSubjects.filter((subject) => {
    const hasLab = labTimetable.some((slot) => slot.subjectId === subject.id && slot.startTime && slot.endTime);
    const hasTutorial = tutorialTimetable.some((slot) => slot.subjectId === subject.id && slot.startTime && slot.endTime);
    return hasLab || hasTutorial;
  });

  if (subjectsWithLabTut.length === 0) {
    return <EmptyState title="No labs or tutorials" description="No subjects have lab or tutorial schedules" />;
  }

  return (
    <>
      {subjectsWithLabTut.map((subject) => {
        const stats = labTutStats[subject.id] || {
          subjectId: subject.id,
          present: 0,
          absent: 0,
          total: 0,
          totalUntilEndDate: 0,
          percentage: 0,
          classesNeeded: 0,
          bunkableClasses: 0,
        };
        const minRequired = subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75;

        return (
          <SubjectCard
            key={subject.id}
            name={subject.name}
            code={subject.code}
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
      })}
    </>
  );
}
