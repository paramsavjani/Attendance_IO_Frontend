import { isAfterClassesEnd } from "@/lib/classesEndDate";
import type { Subject, TimetableSlot } from "@/types/attendance";

export interface LectureSlotDefinition {
  index: number;
  startTime: string;
  endTime: string;
}

// One row in the day's timeline: a lecture/lab/tutorial slot, an extra class, or a merged free gap
export type ScheduleSlot = {
  time: string;
  slotIndex: number | null;
  startTime: string;
  endTime: string;
  subject: Subject | null;
  isCustom: boolean;
  type: "lecture" | "lab" | "tutorial";
  location?: string;
  isExtraClass?: boolean;
  extraClassIndex?: number;
  extraListIndex?: number;
  freeCount?: number;
};

/** Format 24h HH:mm time as h:mm AM/PM for display. */
export function formatTime(time: string): string {
  const [hours, minutes] = time.split(":");
  const hour = parseInt(hours);
  const ampm = hour >= 12 ? "PM" : "AM";
  const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
  return `${displayHour}:${minutes} ${ampm}`;
}

export function slotStartTime(slot: ScheduleSlot): string {
  return slot.startTime || (slot.time ? slot.time.split(" - ")[0] : "");
}

export function slotEndTime(slot: ScheduleSlot): string {
  return slot.endTime || (slot.time ? slot.time.split(" - ")[1] : "");
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

interface BuildScheduleParams {
  date: Date;
  includeLabTutorial?: boolean;
  classesEndDate: Date | null;
  timetable: TimetableSlot[];
  lectureSlots: LectureSlotDefinition[];
  labTimetable: TimetableSlot[];
  tutorialTimetable: TimetableSlot[];
  enrolledSubjects: Subject[];
}

export function buildScheduleForDate({
  date,
  includeLabTutorial = true,
  classesEndDate,
  timetable,
  lectureSlots,
  labTimetable,
  tutorialTimetable,
  enrolledSubjects,
}: BuildScheduleParams): ScheduleSlot[] {
  const dayOfWeek = date.getDay();
  if (dayOfWeek === 0 || dayOfWeek === 6) return [];
  if (isAfterClassesEnd(date, classesEndDate)) return []; // semester over: no timetable classes

  const adjustedDay = dayOfWeek - 1;
  const daySlots = timetable.filter((slot) => slot.day === adjustedDay);

  // Get standard lecture slots (dynamic from backend - includes afternoon slots) - always show all
  const standardSlots: ScheduleSlot[] = lectureSlots.map(({ index: slotIndex, startTime, endTime }) => {
    const slot = daySlots.find((s) => s.timeSlot === slotIndex && !s.startTime);
    return {
      time: `${startTime} - ${endTime}`,
      slotIndex,
      startTime,
      endTime,
      subject: slot?.subjectId ? enrolledSubjects.find((s) => s.id === slot.subjectId) || null : null,
      isCustom: false,
      type: "lecture" as const,
      location: slot?.location || undefined, // room for this day, if not the course's usual one
    };
  });

  // Get custom slots
  const customSlots: ScheduleSlot[] = daySlots
    .filter((s) => s.startTime && s.endTime)
    .map((slot) => {
      const start = slot.startTime!;
      const end = slot.endTime!;
      return {
        time: `${formatTime(start)} - ${formatTime(end)}`,
        slotIndex: null,
        startTime: start,
        endTime: end,
        subject: slot.subjectId ? enrolledSubjects.find((s) => s.id === slot.subjectId) || null : null,
        isCustom: true,
        type: "lecture" as const,
        location: slot.location || undefined,
      };
    });

  // Get lab/tutorial slots if requested
  let labTutorialSlots: ScheduleSlot[] = [];
  if (includeLabTutorial) {
    const labDaySlots = labTimetable.filter(
      (slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId,
    );
    const tutorialDaySlots = tutorialTimetable.filter(
      (slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId,
    );

    labTutorialSlots = [
      ...labDaySlots.map((slot) => {
        const start = slot.startTime!;
        const end = slot.endTime!;
        return {
          time: `${formatTime(start)} - ${formatTime(end)}`,
          slotIndex: null,
          startTime: start,
          endTime: end,
          subject: enrolledSubjects.find((s) => s.id === slot.subjectId) || null,
          isCustom: true,
          type: "lab" as const,
          location: slot.location || undefined,
        };
      }),
      ...tutorialDaySlots.map((slot) => {
        const start = slot.startTime!;
        const end = slot.endTime!;
        return {
          time: `${formatTime(start)} - ${formatTime(end)}`,
          slotIndex: null,
          startTime: start,
          endTime: end,
          subject: enrolledSubjects.find((s) => s.id === slot.subjectId) || null,
          isCustom: true,
          type: "tutorial" as const,
          location: slot.location || undefined,
        };
      }),
    ];
  }

  return [...standardSlots, ...customSlots, ...labTutorialSlots].sort((a, b) => {
    const aTime = a.startTime.split(":").map(Number);
    const bTime = b.startTime.split(":").map(Number);
    return aTime[0] * 60 + aTime[1] - (bTime[0] * 60 + bTime[1]);
  });
}

export function buildExtraClassSlots(
  extraClassesForDate: string[],
  enrolledSubjects: Subject[],
): ScheduleSlot[] {
  const subjectCounts = new Map<string, number>();
  return extraClassesForDate
    .map((subjectId, listIdx) => {
      const subject = enrolledSubjects.find((s) => s.id === subjectId);
      if (!subject) return null;
      const extraClassIndex = subjectCounts.get(subjectId) ?? 0;
      subjectCounts.set(subjectId, extraClassIndex + 1);
      return {
        time: "",
        slotIndex: null,
        startTime: "",
        endTime: "",
        subject,
        isCustom: true,
        isExtraClass: true,
        extraClassIndex,
        // Position in extraClassesForDate (for deletion). Stored explicitly so it stays
        // correct regardless of how fullSchedule is trimmed/reordered for display.
        extraListIndex: listIdx,
        type: "lecture" as const,
      };
    })
    .filter(Boolean) as ScheduleSlot[];
}

export function buildFullSchedule(schedule: ScheduleSlot[], extraClassSlots: ScheduleSlot[]): ScheduleSlot[] {
  const combined = [...schedule, ...extraClassSlots];
  // Trim leading & trailing empty (no-subject) lecture slots so the timeline spans
  // just the student's actual class day (gaps between classes are kept). This keeps
  // the view clean now that lecture slots span both morning and afternoon - a student
  // with only morning classes won't see a wall of empty afternoon slots.
  const firstWithSubject = combined.findIndex((s) => s.subject);
  if (firstWithSubject === -1) return []; // no classes at all -> show the "No classes" empty state
  let lastWithSubject = combined.length - 1;
  while (lastWithSubject >= 0 && !combined[lastWithSubject].subject) lastWithSubject--;
  const trimmed = combined.slice(firstWithSubject, lastWithSubject + 1);
  // Collapse runs of consecutive free slots into a single compact "Free" row that spans
  // the whole gap, so a two-hour break takes one thin line instead of two full-height rows.
  const merged: ScheduleSlot[] = [];
  for (const slot of trimmed) {
    const prev = merged[merged.length - 1];
    if (!slot.subject && prev && !prev.subject) {
      const end = slotEndTime(slot);
      const start = slotStartTime(prev);
      merged[merged.length - 1] = {
        ...prev,
        startTime: start,
        endTime: end,
        time: `${start} - ${end}`,
        freeCount: (prev.freeCount ?? 1) + 1,
      };
      continue;
    }
    merged.push(slot);
  }
  return merged;
}

/**
 * Index of the first afternoon slot (start hour >= 13:00). Used to render a
 * morning/afternoon divider. -1 (or 0) means no divider needed.
 */
export function findFirstAfternoonIndex(fullSchedule: ScheduleSlot[]): number {
  return fullSchedule.findIndex((s) => {
    const st = slotStartTime(s);
    const h = st ? parseInt(st.split(":")[0]) : null;
    return h !== null && h >= 13;
  });
}
