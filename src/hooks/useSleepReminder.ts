import { useEffect, useMemo, useState } from "react";
import { addDays, format, setHours, setMinutes, startOfDay } from "date-fns";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import type { Subject, TimetableSlot } from "@/types/attendance";

export interface SleepWarning {
  hours: number;
  minutes: number;
}

interface SleepScheduleSlot {
  subject: { id: string } | null;
  slotIndex?: number | null;
  startTime?: string;
  endTime?: string;
  isCustom?: boolean;
}

interface UseSleepReminderParams {
  student: unknown;
  timetable: TimetableSlot[];
  enrolledSubjects: Subject[];
  labTimetable: TimetableSlot[];
  tutorialTimetable: TimetableSlot[];
  isLoadingTimetable: boolean;
  isLoadingAttendance: boolean;
  isLoadingLab: boolean;
  isLoadingTutorial: boolean;
  todayAttendance: Record<string, "present" | "absent" | "cancelled" | null>;
  dateKey: string;
  getScheduleForDate: (date: Date, includeLabTutorial?: boolean) => SleepScheduleSlot[];
}

/**
 * Computes the "time until first lecture" reminder when the gap before the next
 * non-cancelled class falls below the student's configured sleep duration.
 */
export function useSleepReminder({
  student,
  timetable,
  enrolledSubjects,
  labTimetable,
  tutorialTimetable,
  isLoadingTimetable,
  isLoadingAttendance,
  isLoadingLab,
  isLoadingTutorial,
  todayAttendance,
  dateKey,
  getScheduleForDate,
}: UseSleepReminderParams): { sleepWarning: SleepWarning | null; isSleepWarningLoading: boolean } {
  const [sleepDurationHours, setSleepDurationHours] = useState<number | null>(null);
  const [sleepWarningTick, setSleepWarningTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setSleepWarningTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  // When sleep warning targets tomorrow, we need tomorrow's attendance (cancelled slots). Context only has selected date.
  const [attendanceForSleepTargetDate, setAttendanceForSleepTargetDate] = useState<Record<string, "present" | "absent" | "cancelled" | null> | null>(null);
  const [sleepTargetDateKey, setSleepTargetDateKey] = useState<string | null>(null);
  const [hasLoadedSleepTargetAttendance, setHasLoadedSleepTargetAttendance] = useState(false);

  // Fetch sleep duration for "time until first lecture" warning
  useEffect(() => {
    if (!student) return;
    const controller = new AbortController();
    const fetchSleepDuration = async () => {
      try {
        const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.GET_SLEEP_DURATION, {
          method: "GET",
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          setSleepDurationHours(data.sleepDurationHours ?? 8);
        } else if (response.status === 404) {
          setSleepDurationHours(8);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setSleepDurationHours(8);
      }
    };
    fetchSleepDuration();
    return () => controller.abort();
  }, [student]);

  // Fetch tomorrow's attendance when sleep warning targets tomorrow (after 15:00). Refetch when user changes date so we always have fresh data (e.g. after they cancel on tomorrow and swipe back to today).
  useEffect(() => {
    if (!student) return;
    const now = new Date();
    if (now.getHours() < 15) {
      setAttendanceForSleepTargetDate(null);
      setSleepTargetDateKey(null);
      setHasLoadedSleepTargetAttendance(false);
      return;
    }
    const tomorrowKey = format(addDays(now, 1), "yyyy-MM-dd");
    const controller = new AbortController();
    const fetchTomorrowAttendance = async () => {
      setHasLoadedSleepTargetAttendance(false);
      try {
        const response = await authenticatedFetch(`${API_CONFIG.ENDPOINTS.GET_MY_ATTENDANCE}?date=${tomorrowKey}`, {
          method: "GET",
          signal: controller.signal,
        });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            setAttendanceForSleepTargetDate(null);
            setSleepTargetDateKey(null);
          }
          return;
        }
        const data = await response.json();
        const attendanceMap: Record<string, "present" | "absent" | "cancelled" | null> = {};
        data.todayAttendance?.forEach((record: { lectureDate: string; subjectId: string; timeSlot?: number | null; startTime?: string; endTime?: string; status: string }) => {
          let key: string;
          if (record.timeSlot != null && record.timeSlot !== undefined) {
            key = `${record.lectureDate}-${record.subjectId}-slot${record.timeSlot}`;
          } else if (record.startTime && record.endTime) {
            key = `${record.lectureDate}-${record.subjectId}-${record.startTime}-${record.endTime}`;
          } else {
            key = `${record.lectureDate}-${record.subjectId}`;
          }
          attendanceMap[key] = record.status as "present" | "absent" | "cancelled";
        });
        if (!controller.signal.aborted) {
          setAttendanceForSleepTargetDate(attendanceMap);
          setSleepTargetDateKey(tomorrowKey);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAttendanceForSleepTargetDate(null);
        setSleepTargetDateKey(null);
      } finally {
        if (!controller.signal.aborted) {
          setHasLoadedSleepTargetAttendance(true);
        }
      }
    };
    fetchTomorrowAttendance();
    return () => controller.abort();
  }, [student, sleepWarningTick, dateKey]);

  const sleepWarning = useMemo(() => {
    const now = new Date();
    const currentHour = now.getHours();
    // Only show between 15:00 (afternoon/evening check) and 05:59 (early-morning check).
    // After 6 AM the reminder is no longer actionable.
    if (currentHour >= 6 && currentHour < 15) return null;
    const sleepHours = sleepDurationHours ?? 8;
    const checkDate = currentHour >= 15 ? addDays(now, 1) : now;
    const targetDate = startOfDay(checkDate);
    const targetDateKey = format(targetDate, "yyyy-MM-dd");
    const daySchedule = getScheduleForDate(targetDate);

    let attendanceToUse: Record<string, "present" | "absent" | "cancelled" | null> | null = null;
    if (targetDateKey === dateKey) {
      if (isLoadingAttendance) return null;
      attendanceToUse = todayAttendance;
    } else {
      if (!hasLoadedSleepTargetAttendance) return null;
      if (sleepTargetDateKey !== targetDateKey || attendanceForSleepTargetDate == null) {
        attendanceToUse = {};
      } else {
        attendanceToUse = attendanceForSleepTargetDate;
      }
    }

    const slotKeyForAttendance = (slot: SleepScheduleSlot) => {
      if (!slot.subject) return null;
      const subjectId = slot.subject.id;
      if (slot.slotIndex != null && !slot.isCustom) {
        return `${targetDateKey}-${subjectId}-slot${slot.slotIndex}`;
      }
      if (slot.startTime && slot.endTime && slot.isCustom) {
        return `${targetDateKey}-${subjectId}-${slot.startTime}-${slot.endTime}`;
      }
      return `${targetDateKey}-${subjectId}`;
    };

    const slotsNotCancelled = daySchedule.filter((s) => {
      if (!s.subject) return false;
      const key = slotKeyForAttendance(s);
      if (key == null) return true;
      const fallbackKey = `${targetDateKey}-${s.subject.id}`;
      const status = (attendanceToUse ?? {})[key] ?? (attendanceToUse ?? {})[fallbackKey];
      return status !== "cancelled";
    });
    const firstSlot = slotsNotCancelled.find((s) => s.subject);
    if (!firstSlot?.startTime) return null;
    const [h, m] = firstSlot.startTime.split(":").map(Number);
    const firstLectureDate = setMinutes(setHours(targetDate, h), m);
    const timeUntilMs = firstLectureDate.getTime() - now.getTime();
    const sleepMs = sleepHours * 60 * 60 * 1000;
    if (timeUntilMs <= 0 || timeUntilMs >= sleepMs) return null;
    const hours = Math.floor(timeUntilMs / (60 * 60 * 1000));
    const minutes = Math.floor((timeUntilMs % (60 * 60 * 1000)) / (60 * 1000));
    return { hours, minutes };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sleepWarningTick, sleepDurationHours, timetable, enrolledSubjects, labTimetable, tutorialTimetable, todayAttendance, dateKey, attendanceForSleepTargetDate, sleepTargetDateKey, hasLoadedSleepTargetAttendance, isLoadingAttendance]);

  const isSleepWarningLoading = useMemo(() => {
    if (sleepDurationHours == null) return true;
    if (isLoadingTimetable || isLoadingAttendance || isLoadingLab || isLoadingTutorial) return true;

    const now = new Date();
    const targetDateKey = format(startOfDay(now.getHours() >= 15 ? addDays(now, 1) : now), "yyyy-MM-dd");
    const isCheckingToday = targetDateKey === dateKey;

    if (isCheckingToday) {
      return false;
    }

    return !hasLoadedSleepTargetAttendance;
  }, [
    sleepDurationHours,
    isLoadingTimetable,
    isLoadingAttendance,
    isLoadingLab,
    isLoadingTutorial,
    dateKey,
    hasLoadedSleepTargetAttendance,
  ]);

  return { sleepWarning, isSleepWarningLoading };
}
