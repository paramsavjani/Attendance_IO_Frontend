import { useCallback, useEffect, useMemo, useState } from "react";
import { addDays, format, isBefore, isToday, isTomorrow, parseISO, startOfDay, subDays } from "date-fns";
import { toast } from "sonner";
import {
  buildExtraClassSlots,
  buildFullSchedule,
  buildScheduleForDate,
  findFirstAfternoonIndex,
  type LectureSlotDefinition,
  type ScheduleSlot,
} from "@/components/dashboard/scheduleUtils";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { isAfterClassesEnd, useClassesEndDate } from "@/lib/classesEndDate";
import { readCachedJson } from "@/lib/offlineCache";
import type { Subject, TimetableSlot } from "@/types/attendance";

const CLASSES_OVER_HOUR = 17;
const CLASSES_OVER_MINUTE = 50;

interface UseDashboardScheduleParams {
  timetable: TimetableSlot[];
  enrolledSubjects: Subject[];
  labTimetable: TimetableSlot[];
  tutorialTimetable: TimetableSlot[];
}

/**
 * Owns the dashboard's selected date, dynamic lecture slots, semester bounds,
 * extra classes (persisted in localStorage), and derived daily schedule.
 */
export function useDashboardSchedule({
  timetable,
  enrolledSubjects,
  labTimetable,
  tutorialTimetable,
}: UseDashboardScheduleParams) {
  // Standard lecture time slots, fetched from backend (do not hardcode - the institute
  // timetable can include slots beyond the classic 8am-12:50pm morning block, e.g. afternoon lectures)
  const [lectureSlots, setLectureSlots] = useState<LectureSlotDefinition[]>(
    () => readCachedJson<LectureSlotDefinition[]>(API_CONFIG.ENDPOINTS.TIME_SLOTS) ?? [],
  );

  const now = new Date();
  const currentHour = now.getHours();
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Determine if showing tomorrow's schedule: default to tomorrow once it's past 5:50 PM,
  // since that's after the day's classes are effectively over.
  const showingTomorrowByDefault =
    currentHour > CLASSES_OVER_HOUR ||
    (currentHour === CLASSES_OVER_HOUR && now.getMinutes() >= CLASSES_OVER_MINUTE);

  const [selectedDate, setSelectedDate] = useState<Date>(() =>
    showingTomorrowByDefault ? addDays(now, 1) : now,
  );
  const [classesStartDate, setClassesStartDate] = useState<Date | null>(null);
  const classesEndDate = useClassesEndDate();

  // Extra classes state - stores subject IDs for extra classes added by user
  // Format: { [dateKey]: string[] } where string[] is array of subject IDs
  const [extraClasses, setExtraClasses] = useState<Record<string, string[]>>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("extraClasses");
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch (e) {
          console.error("Error parsing extraClasses from localStorage:", e);
        }
      }
    }
    return {};
  });
  const [addClassDialogOpen, setAddClassDialogOpen] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("extraClasses", JSON.stringify(extraClasses));
    }
  }, [extraClasses]);

  // Fetch standard lecture time slots (dynamic - varies by semester's timetable)
  useEffect(() => {
    const controller = new AbortController();
    const fetchLectureSlots = async () => {
      try {
        const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.TIME_SLOTS, {
          method: "GET",
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          setLectureSlots(data);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Error fetching time slots:", error);
      }
    };
    fetchLectureSlots();
    return () => controller.abort();
  }, []);

  // Fetch classes start date
  useEffect(() => {
    const controller = new AbortController();
    fetch(API_CONFIG.ENDPOINTS.CLASSES_START_DATE, {
      credentials: "include",
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.startDate) {
          setClassesStartDate(parseISO(data.startDate));
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Error fetching classes start date:", err);
      });
    return () => controller.abort();
  }, []);

  const getScheduleForDate = useCallback(
    (date: Date, includeLabTutorial: boolean = true): ScheduleSlot[] =>
      buildScheduleForDate({
        date,
        includeLabTutorial,
        classesEndDate,
        timetable,
        lectureSlots,
        labTimetable,
        tutorialTimetable,
        enrolledSubjects,
      }),
    [classesEndDate, timetable, lectureSlots, labTimetable, tutorialTimetable, enrolledSubjects],
  );

  const schedule = useMemo(
    () => getScheduleForDate(selectedDate, true),
    [selectedDate, getScheduleForDate],
  );

  const dateKey = format(selectedDate, "yyyy-MM-dd");
  const extraClassesForDate = useMemo(
    () => extraClasses[dateKey] || [],
    [extraClasses, dateKey],
  );
  const extraClassSlots = useMemo(
    () => buildExtraClassSlots(extraClassesForDate, enrolledSubjects),
    [extraClassesForDate, enrolledSubjects],
  );
  const fullSchedule = useMemo(
    () => buildFullSchedule(schedule, extraClassSlots),
    [schedule, extraClassSlots],
  );
  const firstAfternoonIndex = useMemo(
    () => findFirstAfternoonIndex(fullSchedule),
    [fullSchedule],
  );

  const isSelectedToday = isToday(selectedDate);
  const isSelectedTomorrow = isTomorrow(selectedDate);
  const isFutureDate = isBefore(startOfDay(now), startOfDay(selectedDate));
  const isPastDate = isBefore(startOfDay(selectedDate), startOfDay(now));
  const isBeforeStartDate = classesStartDate
    ? isBefore(startOfDay(selectedDate), startOfDay(classesStartDate))
    : false;
  const isSemesterOver = isAfterClassesEnd(selectedDate, classesEndDate);

  const navigateDate = useCallback((direction: "prev" | "next") => {
    setSelectedDate((prev) =>
      direction === "prev" ? subDays(prev, 1) : addDays(prev, 1),
    );
  }, []);

  const goToToday = () => setSelectedDate(now);

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      setSelectedDate(date);
      setCalendarOpen(false);
    }
  };

  const handleAddClass = (subjectId: string) => {
    setExtraClasses((prev) => {
      const current = prev[dateKey] || [];
      // Always add, even if same subject (allows multiple extra classes for same subject)
      return { ...prev, [dateKey]: [...current, subjectId] };
    });
    setAddClassDialogOpen(false);
    toast.success("Class added successfully");
  };

  const removeExtraClassAt = useCallback((targetDateKey: string, listIndex: number) => {
    setExtraClasses((prev) => {
      const current = prev[targetDateKey] || [];
      const updated = current.filter((_, idx) => idx !== listIndex);

      if (updated.length === 0) {
        const newState = { ...prev };
        delete newState[targetDateKey];
        return newState;
      }
      return { ...prev, [targetDateKey]: updated };
    });
  }, []);

  return {
    lectureSlots,
    selectedDate,
    currentHour,
    calendarOpen,
    setCalendarOpen,
    dateKey,
    classesStartDate,
    classesEndDate,
    isSelectedToday,
    isSelectedTomorrow,
    isFutureDate,
    isPastDate,
    isBeforeStartDate,
    isSemesterOver,
    navigateDate,
    goToToday,
    handleDateSelect,
    extraClassesForDate,
    addClassDialogOpen,
    setAddClassDialogOpen,
    handleAddClass,
    removeExtraClassAt,
    getScheduleForDate,
    fullSchedule,
    firstAfternoonIndex,
  };
}
