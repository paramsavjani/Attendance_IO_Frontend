import { useEffect, useState } from "react";
import type { LabTutorialStats } from "@/components/dashboard/LabTutorialTab";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { readCachedJson } from "@/lib/offlineCache";
import type { TimetableSlot } from "@/types/attendance";

function toLabTutStatsMap(subjectStats?: LabTutorialStats[]): Record<string, LabTutorialStats> {
  const statsMap: Record<string, LabTutorialStats> = {};
  subjectStats?.forEach((stat) => {
    statsMap[stat.subjectId] = {
      subjectId: stat.subjectId,
      present: stat.present,
      absent: stat.absent,
      total: stat.total,
      totalUntilEndDate: stat.totalUntilEndDate,
      percentage: stat.percentage,
      classesNeeded: stat.classesNeeded,
      bunkableClasses: stat.bunkableClasses,
    };
  });
  return statsMap;
}

/** Loads lab/tutorial timetables (seeded from offline cache) and keeps their stats fresh after marks. */
export function useLabTutorialData(
  student: unknown,
  todayAttendance: Record<string, "present" | "absent" | "cancelled" | null>,
) {
  // Seeded from the saved copy so the schedule draws instantly; the effects below refresh them
  const [labTimetable, setLabTimetable] = useState<TimetableSlot[]>(
    () => readCachedJson<{ slots?: TimetableSlot[] }>(API_CONFIG.ENDPOINTS.LAB_TIMETABLE)?.slots ?? [],
  );
  const [tutorialTimetable, setTutorialTimetable] = useState<TimetableSlot[]>(
    () => readCachedJson<{ slots?: TimetableSlot[] }>(API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE)?.slots ?? [],
  );
  // No loading state when the saved copy already drew them
  const [isLoadingLab, setIsLoadingLab] = useState(() => !readCachedJson(API_CONFIG.ENDPOINTS.LAB_TIMETABLE));
  const [isLoadingTutorial, setIsLoadingTutorial] = useState(
    () => !readCachedJson(API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE),
  );
  const [labTutStats, setLabTutStats] = useState<Record<string, LabTutorialStats>>({});
  const [isLoadingLabTutStats, setIsLoadingLabTutStats] = useState(true);

  useEffect(() => {
    if (!student) {
      setIsLoadingLab(false);
      return;
    }

    const controller = new AbortController();
    const fetchLabTimetable = async () => {
      try {
        const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.LAB_TIMETABLE, {
          method: "GET",
          signal: controller.signal,
        });

        if (response.ok) {
          const data = await response.json();
          setLabTimetable(data.slots || []);
        } else {
          setLabTimetable([]);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Error fetching lab timetable:", error);
        setLabTimetable([]);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingLab(false);
        }
      }
    };

    fetchLabTimetable();
    return () => controller.abort();
  }, [student]);

  useEffect(() => {
    if (!student) {
      setIsLoadingTutorial(false);
      return;
    }

    const controller = new AbortController();
    const fetchTutorialTimetable = async () => {
      try {
        const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE, {
          method: "GET",
          signal: controller.signal,
        });

        if (response.ok) {
          const data = await response.json();
          setTutorialTimetable(data.slots || []);
        } else {
          setTutorialTimetable([]);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Error fetching tutorial timetable:", error);
        setTutorialTimetable([]);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingTutorial(false);
        }
      }
    };

    fetchTutorialTimetable();
    return () => controller.abort();
  }, [student]);

  useEffect(() => {
    if (!student) {
      setIsLoadingLabTutStats(false);
      return;
    }

    const controller = new AbortController();
    const fetchLabTutStats = async () => {
      try {
        setIsLoadingLabTutStats(true);
        const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.GET_LAB_TUTORIAL_ATTENDANCE, {
          method: "GET",
          signal: controller.signal,
        });

        if (response.ok) {
          const data = await response.json();
          setLabTutStats(toLabTutStatsMap(data.subjectStats));
        } else {
          setLabTutStats({});
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error("Error fetching lab/tutorial attendance stats:", error);
        setLabTutStats({});
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingLabTutStats(false);
        }
      }
    };

    fetchLabTutStats();
    return () => controller.abort();
  }, [student]);

  // Refresh lab/tutorial stats when attendance is marked
  useEffect(() => {
    if (!student || isLoadingLabTutStats) return;

    const controller = new AbortController();
    // Refresh stats after a short delay to allow backend to process
    const timeoutId = setTimeout(() => {
      const fetchLabTutStats = async () => {
        try {
          const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.GET_LAB_TUTORIAL_ATTENDANCE, {
            method: "GET",
            signal: controller.signal,
          });

          if (response.ok) {
            const data = await response.json();
            setLabTutStats(toLabTutStatsMap(data.subjectStats));
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
          console.error("Error refreshing lab/tutorial attendance stats:", error);
        }
      };

      fetchLabTutStats();
    }, 500);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [todayAttendance, student, isLoadingLabTutStats]);

  return {
    labTimetable,
    tutorialTimetable,
    labTutStats,
    isLoadingLab,
    isLoadingTutorial,
    isLoadingLabTutStats,
  };
}
