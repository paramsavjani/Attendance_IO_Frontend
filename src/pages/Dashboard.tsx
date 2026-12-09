import { useState, useMemo, useEffect, useRef, useCallback, Fragment } from "react";
import { Capacitor } from "@capacitor/core";
import { trackAppEvent, useAuth } from "@/contexts/AuthContext";
import { useAttendance } from "@/contexts/AttendanceContext";
import { AppLayout } from "@/components/layout/AppLayout";
import { format, addDays, subDays, isToday, isBefore, startOfDay, isTomorrow, parseISO, setHours, setMinutes } from "date-fns";
import { SubjectCard } from "@/components/attendance/SubjectCard";
import { FinalAttendance } from "@/components/attendance/FinalAttendance";
import {
  ChevronLeft,
  ChevronRight,
  CalendarSearch,
  Plane,
  Sun,
  Sunrise,
  Loader2,
  Check,
  X,
  Ban,
  BookOpen,
  Laptop,
  GraduationCap,
  Plus,
  Trash2,
  Moon,
  Info,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { API_CONFIG, authenticatedFetch, getAppBuildNumber } from "@/lib/api";
import { isAfterClassesEnd, useClassesEndDate } from "@/lib/classesEndDate";
import { readCachedJson } from "@/lib/offlineCache";
import { Subject, TimetableSlot } from "@/types/attendance";
import { UrgentNotice } from "@/types/notice";
import { fetchActiveNotices, markNoticeSeen, reportNotice } from "@/lib/notices";
import { NoticeCard } from "@/components/notices/NoticeCard";
import { CreateNoticeDialog } from "@/components/notices/CreateNoticeDialog";
import { BellRing } from "lucide-react";

// One row in the day's timeline: a lecture/lab/tutorial slot, an extra class, or a merged free gap
type ScheduleSlot = {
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

type ApiSubjectStat = {
  subjectId: string;
  present: number;
  absent: number;
  total: number;
  totalUntilEndDate: number;
  percentage: number;
  classesNeeded: number;
  bunkableClasses: number;
};
import { toast } from "sonner";
import { useLocation } from "react-router-dom";
import { isOverlayOpen } from "@/lib/backOverlay";
import { usePollFeed } from "@/hooks/usePollFeed";
import { PollsHomeEntry } from "@/components/polls/PollsHomeEntry";
import { LeavePlannerSheet } from "@/components/leave/LeavePlannerSheet";
import { WidgetLaunchPopup } from "@/components/widgets/WidgetLaunchPopup";
import { maybeAskForReview } from "@/lib/in-app-review";
import { adoptClassCheck, canPinWidget, getWidgetCounts, refreshWidgetProgress, reportWidgetCounts, totalWidgets, updateWidget, type WidgetClass, type WidgetSubject } from "@/lib/widgetBridge";
import { PollsSheet, type PollsSheetView } from "@/components/polls/PollsSheet";
import { PollActionDialogs } from "@/components/polls/PollActionDialogs";
import type { Poll } from "@/types/poll";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DemoBanner } from "@/components/DemoBanner";

/** First Play Store build (1.0.362) the widget popup is shown on; older ones get the update prompt. */
const WIDGET_POPUP_MIN_BUILD = 411;

// Swipe navigation hook
function useSwipeNavigation(onSwipeLeft: () => void, onSwipeRight: () => void) {
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);
  const minSwipeDistance = 50;

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    touchEndX.current = null;
    touchStartX.current = e.targetTouches[0].clientX;
  }, []);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  }, []);

  const onTouchEnd = useCallback(() => {
    if (!touchStartX.current || !touchEndX.current) return;

    const distance = touchStartX.current - touchEndX.current;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;

    if (isLeftSwipe) {
      onSwipeLeft(); // Navigate to next day
    } else if (isRightSwipe) {
      onSwipeRight(); // Navigate to previous day
    }

    touchStartX.current = null;
    touchEndX.current = null;
  }, [onSwipeLeft, onSwipeRight]);

  return { onTouchStart, onTouchMove, onTouchEnd };
}

const DOUBLE_BACK_PRESS_MS = 1000;


/** A class's mark today, using the same keys as AttendanceContext (slot for lectures, times otherwise). */
function markFor(
  marks: Record<string, string>,
  date: string,
  subjectId: string,
  slot: { slotIndex: number | null; startTime: string; endTime: string; isCustom?: boolean },
): WidgetClass["status"] {
  const base = `${date}-${subjectId}`;
  const key = slot.slotIndex !== null && slot.slotIndex !== undefined && !slot.isCustom
    ? `${base}-slot${slot.slotIndex}`
    : `${base}-${slot.startTime}-${slot.endTime}`;
  const status = marks[key] ?? marks[base];
  return status === "present" || status === "absent" || status === "cancelled" ? status : null;
}

export default function Dashboard() {
  const { student } = useAuth();
  const {
    enrolledSubjects,
    timetable,
    subjectStats,
    subjectStatsToday,
    subjectMinAttendance,
    todayAttendance,
    markAttendance,
    setSubjectMin,
    fetchAttendanceForDate,
    isLoadingAttendance,
    isLoadingTimetable,
    savingState,
    attendanceIds,
    trackingOfficialCutoffDate,
  } = useAttendance();
  const lastBackPressAt = useRef<number | null>(null);

  // Class polls
  const polls = usePollFeed(Boolean(student));
  const [pollsSheetOpen, setPollsSheetOpen] = useState(false);
  const [pollsSheetView, setPollsSheetView] = useState<PollsSheetView>("list");
  const [reportingPoll, setReportingPoll] = useState<Poll | null>(null);
  const [deletingPoll, setDeletingPoll] = useState<Poll | null>(null);
  const openPollsSheet = (view: PollsSheetView) => {
    setPollsSheetView(view);
    setPollsSheetOpen(true);
  };

  // Deep link from popups and notifications: /dashboard?polls=open (list) or ?polls=ask (new poll).
  const location = useLocation();
  useEffect(() => {
    const target = new URLSearchParams(location.search).get("polls");
    if (target !== "open" && target !== "ask") return;
    // Drop the parameter from the address bar without a router navigation: AppLayout keys the
    // page on location.key, so navigating would remount Dashboard and lose the open sheet.
    window.history.replaceState(
      window.history.state,
      "",
      window.location.href.replace(/([?&])polls=(open|ask)&?/, "$1").replace(/[?&]$/, ""),
    );
    // Wait for whatever sent us here (a popup) to finish closing; its focus hand-back would
    // otherwise count as an outside tap and close the sheet straight away.
    const timer = setTimeout(() => openPollsSheet(target === "ask" ? "create" : "list"), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search]);

  // App-icon shortcut "Plan a leave": /dashboard?leave=open
  useEffect(() => {
    if (new URLSearchParams(location.search).get("leave") !== "open") return;
    window.history.replaceState(
      window.history.state,
      "",
      window.location.href.replace(/([?&])leave=open&?/, "$1").replace(/[?&]$/, ""),
    );
    const timer = setTimeout(() => setLeavePlannerOpen(true), 400);
    return () => clearTimeout(timer);
  }, [location.search]);

  // Introduce home-screen widgets once, after the student has updated from the Play Store to a
  // build that can add them from the app; until then the update prompt is what they see.
  const [widgetPromoOpen, setWidgetPromoOpen] = useState(false);
  useEffect(() => {
    if (!student || student.isDemo) return;
    const key = "attendance_io_widget_launch_seen";
    try {
      if (localStorage.getItem(key)) return;
      // The web code built into 1.0.362 still shows the older bottom-sheet intro before this update
      // arrives; a student who has seen that one isn't shown this one too.
      if (localStorage.getItem("attendance_io_widget_promo_seen")) return;
    } catch {
      return;
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    let cancelled = false;
    void Promise.all([getAppBuildNumber(), getWidgetCounts(), canPinWidget()]).then(([build, counts, pin]) => {
      if (cancelled || build < WIDGET_POPUP_MIN_BUILD || !counts || pin === null) return;
      if (totalWidgets(counts) > 0) {
        localStorage.setItem(key, "1");
        return;
      }
      // Let the app settle, and never on top of another popup
      let waited = 0;
      timer = setInterval(() => {
        waited += 1;
        if (waited < 3 || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
        clearInterval(timer);
        localStorage.setItem(key, "1");
        localStorage.setItem("attendance_io_widget_promo_seen", "1");
        setWidgetPromoOpen(true);
      }, 1000);
    });
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [student]);

  // Let the phone ask after each class itself (with buttons to mark), in place of the server's push
  useEffect(() => {
    if (student && !student.isDemo) void adoptClassCheck(student);
  }, [student]);

  // On home (Dashboard) only: double back button closes the app
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | undefined;
    (async () => {
      const { App } = await import("@capacitor/app");
      listenerHandle = await App.addListener("backButton", () => {
        if (isOverlayOpen()) return;
        const now = Date.now();
        if (lastBackPressAt.current !== null && now - lastBackPressAt.current <= DOUBLE_BACK_PRESS_MS) {
          lastBackPressAt.current = null;
          App.exitApp();
        } else {
          lastBackPressAt.current = now;
        }
      });
    })();
    return () => {
      listenerHandle?.remove();
    };
  }, []);

  // Lab/Tutorial timetable states
  // Seeded from the saved copy so the schedule draws instantly; the effects below refresh them
  const [labTimetable, setLabTimetable] = useState<TimetableSlot[]>(
    () => readCachedJson<{ slots?: TimetableSlot[] }>(API_CONFIG.ENDPOINTS.LAB_TIMETABLE)?.slots ?? []
  );
  const [tutorialTimetable, setTutorialTimetable] = useState<TimetableSlot[]>(
    () => readCachedJson<{ slots?: TimetableSlot[] }>(API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE)?.slots ?? []
  );
  // No loading state when the saved copy already drew them
  const [isLoadingLab, setIsLoadingLab] = useState(() => !readCachedJson(API_CONFIG.ENDPOINTS.LAB_TIMETABLE));
  const [isLoadingTutorial, setIsLoadingTutorial] = useState(() => !readCachedJson(API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE));

  // Standard lecture time slots, fetched from backend (do not hardcode - the institute
  // timetable can include slots beyond the classic 8am-12:50pm morning block, e.g. afternoon lectures)
  const [lectureSlots, setLectureSlots] = useState<{ index: number; startTime: string; endTime: string }[]>(
    () => readCachedJson<{ index: number; startTime: string; endTime: string }[]>(API_CONFIG.ENDPOINTS.TIME_SLOTS) ?? []
  );

  // Lab/Tutorial attendance stats
  const [labTutStats, setLabTutStats] = useState<Record<string, {
    subjectId: string;
    present: number;
    absent: number;
    total: number;
    totalUntilEndDate: number;
    percentage: number;
    classesNeeded: number;
    bunkableClasses: number;
  }>>({});
  const [isLoadingLabTutStats, setIsLoadingLabTutStats] = useState(true);

  const now = new Date();
  const currentHour = now.getHours();
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Extra classes state - stores subject IDs for extra classes added by user
  // Format: { [dateKey]: string[] } where string[] is array of subject IDs
  // Persist to localStorage
  const [extraClasses, setExtraClasses] = useState<Record<string, string[]>>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('extraClasses');
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch (e) {
          console.error('Error parsing extraClasses from localStorage:', e);
        }
      }
    }
    return {};
  });
  const [addClassDialogOpen, setAddClassDialogOpen] = useState(false);
  const [createNoticeDialogOpen, setCreateNoticeDialogOpen] = useState(false);
  const [noticePreselectedSubject, setNoticePreselectedSubject] = useState<Subject | null>(null);
  const [activeNotices, setActiveNotices] = useState<UrgentNotice[]>([]);
  const [dismissedNoticeIds, setDismissedNoticeIds] = useState<string[]>([]);
  const [leavePlannerOpen, setLeavePlannerOpen] = useState(false);
  // Same rule as the Subjects tab: the student's own minimum, then the course's, then 75%
  const minimumFor = useCallback(
    (subject: Subject) => subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75,
    [subjectMinAttendance]
  );

  // Track which extra class is being deleted (for loading state)
  const [deletingExtraClass, setDeletingExtraClass] = useState<{ subjectId: string; index: number } | null>(null);

  // Sleep duration for "time until first lecture" warning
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

  // Persist extra classes to localStorage whenever they change
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('extraClasses', JSON.stringify(extraClasses));
    }
  }, [extraClasses]);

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
        console.error('Error fetching time slots:', error);
      }
    };
    fetchLectureSlots();
    return () => controller.abort();
  }, []);

  // Helper to format time for display
  const formatTime = (time: string) => {
    const [hours, minutes] = time.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  // Fetch lab timetable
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
        console.error('Error fetching lab timetable:', error);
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

  // Fetch tutorial timetable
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
        console.error('Error fetching tutorial timetable:', error);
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

  // Fetch lab/tutorial attendance stats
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
          const statsMap: Record<string, ApiSubjectStat> = {};
          data.subjectStats?.forEach((stat: ApiSubjectStat) => {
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
          setLabTutStats(statsMap);
        } else {
          setLabTutStats({});
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.error('Error fetching lab/tutorial attendance stats:', error);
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
            const statsMap: Record<string, ApiSubjectStat> = {};
            data.subjectStats?.forEach((stat: ApiSubjectStat) => {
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
            setLabTutStats(statsMap);
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return;
          console.error('Error refreshing lab/tutorial attendance stats:', error);
        }
      };

      fetchLabTutStats();
    }, 500);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [todayAttendance, student, isLoadingLabTutStats]);

  // Load active urgent notices for today
  useEffect(() => {
    if (!student) return;
    const loadNotices = async () => {
      try {
        const notices = await fetchActiveNotices();
        setActiveNotices(notices);
      } catch (e) {
        console.error("Failed to load active notices:", e);
      }
    };
    loadNotices();
  }, [student]);

  // Get schedule for any date - returns standard lecture slots + custom slots + lab/tutorial
  function getScheduleForDate(date: Date, includeLabTutorial: boolean = true) {
    const dayOfWeek = date.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return [];
    if (isAfterClassesEnd(date, classesEndDate)) return []; // semester over: no timetable classes

    const adjustedDay = dayOfWeek - 1;
    const daySlots = timetable.filter((slot) => slot.day === adjustedDay);

    // Get standard lecture slots (dynamic from backend - includes afternoon slots) - always show all
    const standardSlots = lectureSlots.map(({ index: slotIndex, startTime, endTime }) => {
      const slot = daySlots.find(s => s.timeSlot === slotIndex && !s.startTime);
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
    const customSlots = daySlots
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
      const labDaySlots = labTimetable.filter((slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId);
      const tutorialDaySlots = tutorialTimetable.filter((slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId);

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

    // Combine and sort by start time
    const allSlots = [...standardSlots, ...customSlots, ...labTutorialSlots].sort((a, b) => {
      const aTime = a.startTime.split(':').map(Number);
      const bTime = b.startTime.split(':').map(Number);
      const aMinutes = aTime[0] * 60 + aTime[1];
      const bMinutes = bTime[0] * 60 + bTime[1];
      return aMinutes - bMinutes;
    });

    return allSlots;
  }

  // Get lab/tutorial schedule only
  function getLabTutorialScheduleForDate(date: Date) {
    const dayOfWeek = date.getDay();
    if (dayOfWeek === 0 || dayOfWeek === 6) return [];
    if (isAfterClassesEnd(date, classesEndDate)) return [];

    const adjustedDay = dayOfWeek - 1;
    const labDaySlots = labTimetable.filter((slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId);
    const tutorialDaySlots = tutorialTimetable.filter((slot) => slot.day === adjustedDay && slot.startTime && slot.endTime && slot.subjectId);

    const allSlots = [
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
        };
      }),
    ].sort((a, b) => {
      const aTime = a.startTime.split(':').map(Number);
      const bTime = b.startTime.split(':').map(Number);
      const aMinutes = aTime[0] * 60 + aTime[1];
      const bMinutes = bTime[0] * 60 + bTime[1];
      return aMinutes - bMinutes;
    });

    return allSlots;
  }

  // Determine if showing tomorrow's schedule: default to tomorrow once it's past 5:50 PM,
  // since that's after the day's classes are effectively over.
  const CLASSES_OVER_HOUR = 17;
  const CLASSES_OVER_MINUTE = 50;
  const showingTomorrowByDefault =
    currentHour > CLASSES_OVER_HOUR ||
    (currentHour === CLASSES_OVER_HOUR && now.getMinutes() >= CLASSES_OVER_MINUTE);

  const [selectedDate, setSelectedDate] = useState<Date>(() =>
    showingTomorrowByDefault ? addDays(now, 1) : now
  );
  const [classesStartDate, setClassesStartDate] = useState<Date | null>(null);
  const classesEndDate = useClassesEndDate();

  // Fetch classes start date
  useEffect(() => {
    const controller = new AbortController();
    fetch(API_CONFIG.ENDPOINTS.CLASSES_START_DATE, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(res => res.json())
      .then(data => {
        if (data.startDate) {
          setClassesStartDate(parseISO(data.startDate));
        }
      })
      .catch(err => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Error fetching classes start date:', err);
      });
    return () => controller.abort();
  }, []);

  const schedule = useMemo(() => getScheduleForDate(selectedDate, true), [selectedDate, timetable, enrolledSubjects, labTimetable, tutorialTimetable, lectureSlots, classesEndDate]);

  // Today's marks for the widget. The context holds whichever date is on screen, so remember
  // today's while it is showing and keep them when the student looks at another day.
  const widgetMarksRef = useRef<Record<string, string>>({});

  // Keep the home-screen widgets' snapshot (next 7 days of classes, and each subject's standing) up to date
  useEffect(() => {
    if (lectureSlots.length === 0 || enrolledSubjects.length === 0) return;
    const todayKey = format(new Date(), "yyyy-MM-dd");
    if (format(selectedDate, "yyyy-MM-dd") === todayKey) {
      widgetMarksRef.current = Object.fromEntries(
        Object.entries(todayAttendance).filter(([key, status]) => key.startsWith(`${todayKey}-`) && status),
      ) as Record<string, string>;
    }
    const marks = widgetMarksRef.current;
    const timer = setTimeout(() => {
      const days: Record<string, WidgetClass[]> = {};
      for (let offset = 0; offset < 7; offset++) {
        const day = addDays(new Date(), offset);
        days[format(day, "yyyy-MM-dd")] = getScheduleForDate(day, true)
          .filter((slot) => slot.subject && slot.startTime && slot.endTime)
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
          .map((slot) => {
            const subject = slot.subject!;
            const stats = slot.type === "lecture" ? subjectStatsToday[subject.id] : undefined;
            return {
              start: slot.startTime.slice(0, 5),
              end: slot.endTime.slice(0, 5),
              name: subject.name,
              room: slot.location || subject.classroomLocation || subject.lecturePlace || subject.code,
              type: slot.type,
              percent: stats && stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : null,
              min: subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75,
              subjectId: subject.id,
              slot: slot.slotIndex ?? null,
              status: offset === 0 ? markFor(marks, todayKey, subject.id, slot) : null,
            };
          });
      }
      const subjects: WidgetSubject[] = enrolledSubjects.map((subject) => {
        const stats = subjectStatsToday[subject.id];
        return {
          name: subject.name,
          code: subject.code,
          present: stats?.present ?? 0,
          total: stats?.total ?? 0,
          percent: stats && stats.total > 0 ? Math.round((stats.present / stats.total) * 100) : null,
          min: subjectMinAttendance[subject.id] ?? subject.minimumCriteria ?? 75,
          canSkip: stats?.bunkableClasses ?? 0,
          needed: stats?.classesNeeded ?? 0,
        };
      });
      void updateWidget(days, subjects).then(() => {
        void reportWidgetCounts(trackAppEvent);
        void refreshWidgetProgress();
      });
    }, 1000);
    return () => clearTimeout(timer);
    // getScheduleForDate reads these same inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timetable, enrolledSubjects, labTimetable, tutorialTimetable, lectureSlots, subjectStatsToday, subjectMinAttendance, todayAttendance, selectedDate, classesEndDate]);

  // Adding or removing a widget happens on the home screen, outside the app; count again when the
  // student comes back so the change is reported now rather than on the next data reload.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void reportWidgetCounts(trackAppEvent);
      void refreshWidgetProgress(); // a trend or streak widget just added needs its numbers
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // A new poll is usually about the class that's coming up, so the form starts on it.
  const suggestedPollSubjectId = useMemo(() => {
    if (!pollsSheetOpen) return null;
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const today = getScheduleForDate(now, true).filter((slot) => slot.subject && slot.startTime);
    const toMinutes = (t: string) => {
      const [h, m] = t.split(":").map(Number);
      return h * 60 + (m || 0);
    };
    const upcoming = today.find((slot) => toMinutes(slot.endTime || slot.startTime) > nowMinutes);
    return (upcoming ?? today[today.length - 1])?.subject?.id ?? null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollsSheetOpen, timetable, enrolledSubjects, labTimetable, tutorialTimetable, lectureSlots, classesEndDate]);
  const labTutorialSchedule = useMemo(() => getLabTutorialScheduleForDate(selectedDate), [selectedDate, labTimetable, tutorialTimetable, enrolledSubjects, classesEndDate]);
  const dateKey = format(selectedDate, "yyyy-MM-dd");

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

  // Get extra classes for the selected date
  const extraClassesForDate = extraClasses[dateKey] || [];

  // Create extra class slots from extra classes; assign extraClassIndex per subject so multiple extras of same subject get unique keys
  const extraClassSlots = useMemo(() => {
    const subjectCounts = new Map<string, number>();
    return extraClassesForDate.map((subjectId, listIdx) => {
      const subject = enrolledSubjects.find((s) => s.id === subjectId);
      if (!subject) return null;
      const extraClassIndex = subjectCounts.get(subjectId) ?? 0;
      subjectCounts.set(subjectId, extraClassIndex + 1);
      return {
        time: "",
        slotIndex: null,
        startTime: "",
        endTime: "",
        subject: subject,
        isCustom: true,
        isExtraClass: true,
        extraClassIndex,
        // Position in extraClassesForDate (for deletion). Stored explicitly so it stays
        // correct regardless of how fullSchedule is trimmed/reordered for display.
        extraListIndex: listIdx,
        type: "lecture" as const,
      };
    }).filter(Boolean) as ScheduleSlot[];
  }, [extraClassesForDate, enrolledSubjects]);

  // Combine regular schedule with extra classes
  const fullSchedule = useMemo(() => {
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
        const end = slot.endTime || (slot.time ? slot.time.split(" - ")[1] : "");
        const start = prev.startTime || (prev.time ? prev.time.split(" - ")[0] : "");
        merged[merged.length - 1] = { ...prev, startTime: start, endTime: end, time: `${start} - ${end}`, freeCount: (prev.freeCount ?? 1) + 1 };
        continue;
      }
      merged.push(slot);
    }
    return merged;
  }, [schedule, extraClassSlots]);

  // Index of the first afternoon slot (start hour >= 13:00). Used to render a
  // morning/afternoon divider. -1 (or 0) means no divider needed (all-morning or all-afternoon day).
  const firstAfternoonIndex = useMemo(() => {
    return fullSchedule.findIndex((s) => {
      const st = s.startTime || (s.time ? s.time.split(" - ")[0] : "");
      const h = st ? parseInt(st.split(":")[0]) : null;
      return h !== null && h >= 13;
    });
  }, [fullSchedule]);

  // If time until first lecture is less than user's sleep duration, show warning at top.
  // Ignore cancelled classes when finding the first lecture.
  // - When checking tomorrow: always use attendanceForSleepTargetDate (fetched separately; refetches when user changes date so cancellations are fresh).
  // - When checking today: use todayAttendance only if context has actually loaded that date (keys start with targetDateKey), else don't show warning (avoids flash when switching to tomorrow).
  const sleepWarning = useMemo(() => {
    const now = new Date();
    const currentHour = now.getHours();
    // Only show between 17:00 (evening check) and 05:59 (early-morning check).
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

    const slotKeyForAttendance = (slot: { subject: { id: string } | null; slotIndex?: number | null; startTime?: string; endTime?: string; isCustom?: boolean }) => {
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
  }, [sleepWarningTick, sleepDurationHours, timetable, enrolledSubjects, labTimetable, tutorialTimetable, todayAttendance, dateKey, attendanceForSleepTargetDate, sleepTargetDateKey]);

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

  const isSelectedToday = isToday(selectedDate);
  const isSelectedTomorrow = isTomorrow(selectedDate);
  const isFutureDate = isBefore(startOfDay(now), startOfDay(selectedDate));
  const isPastDate = isBefore(startOfDay(selectedDate), startOfDay(now));
  const isBeforeStartDate = classesStartDate ? isBefore(startOfDay(selectedDate), startOfDay(classesStartDate)) : false;
  const isSemesterOver = isAfterClassesEnd(selectedDate, classesEndDate);
  const canMarkAttendance = true; // Allow marking for any date

  // Calculate if a subject needs attention (below minimum requirement)
  // Always use today's stats to show final attendance up to now
  // Helper to get attendance status with fallback to old format
  const getAttendanceStatus = (subjectId: string, slotIndex?: number | null, startTime?: string, endTime?: string, isCustom?: boolean) => {
    const fallbackKey = `${dateKey}-${subjectId}`; // Old format for backward compatibility

    // Try time-specific key first
    let slotKey: string;
    if (slotIndex !== null && slotIndex !== undefined && !isCustom) {
      slotKey = `${dateKey}-${subjectId}-slot${slotIndex}`;
    } else if (startTime && endTime && isCustom) {
      slotKey = `${dateKey}-${subjectId}-${startTime}-${endTime}`;
    } else {
      slotKey = fallbackKey;
    }

    // Try time-specific key first, then fall back to old format
    return todayAttendance[slotKey] || todayAttendance[fallbackKey] || null;
  };

  const getSubjectAttendanceInfo = (subjectId: string) => {
    const stats = subjectStatsToday[subjectId];
    const subject = enrolledSubjects.find(s => s.id === subjectId);
    // Use user's custom minimum, then subject's minimumCriteria, then fallback to 75
    // Use ?? instead of || to respect 0 as a valid value
    const minRequired = subjectMinAttendance[subjectId] ?? subject?.minimumCriteria ?? 75;

    // Always calculate percentage, even if stats don't exist or total is 0
    let percent = 0;
    if (stats && stats.total > 0) {
      percent = (stats.present / stats.total) * 100;
    }

    const needsAttention = percent < minRequired;

    return { percent, needsAttention, minRequired };
  };

  // Helper to check if a specific slot is being saved
  const isSlotSaving = (
    subjectId: string,
    slotIndex?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number
  ) => {
    if (!savingState || savingState.subjectId !== subjectId) {
      return false;
    }
    if (isExtraClass) {
      return (
        !savingState.timeSlot &&
        !savingState.startTime &&
        !savingState.endTime &&
        (extraClassIndex === undefined || savingState.extraClassIndex === extraClassIndex)
      );
    }

    // Check if time slot information matches
    if (slotIndex !== null && slotIndex !== undefined) {
      // Standard slot - check timeSlot
      return savingState.timeSlot === slotIndex;
    } else if (startTime && endTime) {
      // Custom slot - check startTime and endTime
      return savingState.startTime === startTime && savingState.endTime === endTime;
    } else {
      // Old format (no time info) - check if savingState also has no time info
      return !savingState.timeSlot && !savingState.startTime && !savingState.endTime;
    }
  };

  const navigateDate = useCallback((direction: "prev" | "next") => {
    setSelectedDate((prev) =>
      direction === "prev" ? subDays(prev, 1) : addDays(prev, 1)
    );
  }, []);

  // Swipe navigation handlers
  const swipeHandlers = useSwipeNavigation(
    () => navigateDate("next"), // Swipe left = next day
    () => navigateDate("prev")  // Swipe right = previous day
  );

  const [showPastDateWarning, setShowPastDateWarning] = useState(false);
  const [pendingAttendance, setPendingAttendance] = useState<{
    subjectId: string;
    status: 'present' | 'absent' | 'cancelled';
    timeSlot?: number | null;
    startTime?: string;
    endTime?: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState("schedule");

  /** Total (your tracking) vs Official (institute) — only used inside Subjects tab */
  const [subjectsAttendanceView, setSubjectsAttendanceView] = useState<"total" | "official">("total");

  const [officialStats, setOfficialStats] = useState<{ subjectId: string; present: number; absent: number; total: number; percentage: number }[]>([]);
  const [officialCutoffDate, setOfficialCutoffDate] = useState<string | null>(null);
  const [isLoadingOfficial, setIsLoadingOfficial] = useState(false);

  useEffect(() => {
    // The Subjects tab's "Official" view, and the dashboard once classes are over (final attendance)
    const wantsOfficial = (activeTab === "subjects" && subjectsAttendanceView === "official") || isSemesterOver;
    if (!wantsOfficial) return;
    const controller = new AbortController();
    const fetchOfficial = async () => {
      setIsLoadingOfficial(true);
      try {
        const response = await authenticatedFetch(`${API_CONFIG.ENDPOINTS.GET_MY_ATTENDANCE}?view=official`, {
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          setOfficialStats(data.subjectStats || []);
          setOfficialCutoffDate(data.officialCutoffDate || null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        console.error("Failed to fetch official attendance:", err);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingOfficial(false);
        }
      }
    };
    fetchOfficial();
    return () => controller.abort();
  }, [activeTab, subjectsAttendanceView, isSemesterOver]);

  const officialBySubjectId = useMemo(() => {
    const m = new Map<string, (typeof officialStats)[number]>();
    officialStats.forEach((s) => m.set(s.subjectId, s));
    return m;
  }, [officialStats]);

  const formatCutoffDisplay = useCallback((iso: string | null | undefined) => {
    if (iso == null || String(iso).trim() === "") return null;
    const d = String(iso).slice(0, 10);
    try {
      return format(parseISO(d), "MMM d, yyyy");
    } catch {
      return d;
    }
  }, []);

  const trackingCutoffLabel = formatCutoffDisplay(trackingOfficialCutoffDate);
  const instituteCutoffLabel = formatCutoffDisplay(officialCutoffDate ?? trackingOfficialCutoffDate);

  // Fetch attendance when date changes
  useEffect(() => {
    fetchAttendanceForDate(dateKey);
  }, [dateKey, fetchAttendanceForDate]);

  const handleMarkAttendance = async (
    index: number,
    subjectId: string,
    status: 'present' | 'absent' | 'cancelled',
    timeSlot?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number
  ) => {
    // Future classes can be planned absent or cancelled; present has to wait for the class to happen.
    if (isFutureDate) {
      if (status === 'present') {
        toast.error("You can't mark present before the class happens");
      } else {
        await markAttendance(subjectId, dateKey, status, timeSlot, startTime, endTime, isExtraClass, extraClassIndex);
      }
      return;
    }

    if (isPastDate) {
      setPendingAttendance({ subjectId, status, timeSlot, startTime, endTime });
      setShowPastDateWarning(true);
      return;
    }

    await markAttendance(subjectId, dateKey, status, timeSlot, startTime, endTime, isExtraClass, extraClassIndex);
    if (status === 'present' && !student?.isDemo) void maybeAskForReview(trackAppEvent);
    void refreshWidgetProgress(true); // the streak and this week's point change with each mark
  };

  const confirmPastDateAttendance = async () => {
    if (pendingAttendance) {
      await markAttendance(
        pendingAttendance.subjectId,
        dateKey,
        pendingAttendance.status,
        pendingAttendance.timeSlot,
        pendingAttendance.startTime,
        pendingAttendance.endTime,
        false // Past date attendance is not for extra classes
      );
      setPendingAttendance(null);
    }
    setShowPastDateWarning(false);
  };

  const goToToday = () => setSelectedDate(now);

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      setSelectedDate(date);
      setCalendarOpen(false);
    }
  };

  // Handle adding an extra class
  const handleAddClass = (subjectId: string) => {
    setExtraClasses((prev) => {
      const current = prev[dateKey] || [];
      // Always add, even if same subject (allows multiple extra classes for same subject)
      return { ...prev, [dateKey]: [...current, subjectId] };
    });
    setAddClassDialogOpen(false);
    toast.success("Class added successfully");
  };

  // Handle deleting an extra class
  // listIndex = index in extraClassesForDate (for removing from list); extraClassIndexForKey = per-subject index (for slot key)
  const handleDeleteExtraClass = async (subjectId: string, listIndex: number, extraClassIndexForKey: number) => {
    setDeletingExtraClass({ subjectId, index: listIndex });

    try {
      const slotKey = `${dateKey}-${subjectId}-extra-${extraClassIndexForKey}`;
      const attendanceId = attendanceIds[slotKey];

      // If attendance exists, delete it from backend
      if (attendanceId) {
        try {
          const deleteResponse = await authenticatedFetch(API_CONFIG.ENDPOINTS.DELETE_ATTENDANCE(attendanceId.toString()), {
            method: 'DELETE',
          });

          if (!deleteResponse.ok) {
            throw new Error('Failed to delete attendance');
          }

        } catch (error) {
          console.error('Error deleting attendance:', error);
          toast.error('Failed to delete attendance record');
          // Continue to remove from UI even if backend deletion fails
        }
      }

      // Remove from extra classes list by list index
      setExtraClasses((prev) => {
        const current = prev[dateKey] || [];
        const updated = current.filter((_, idx) => idx !== listIndex);

        if (updated.length === 0) {
          const newState = { ...prev };
          delete newState[dateKey];
          return newState;
        }
        return { ...prev, [dateKey]: updated };
      });

      toast.success("Extra class removed");

      // Refresh attendance data to update stats
      await fetchAttendanceForDate(dateKey);
    } finally {
      // Clear loading state
      setDeletingExtraClass(null);
    }
  };

  // Count classes for today
  const todayClasses = schedule.filter(s => s.subject).length;
  const markedClasses = schedule.filter(s => {
    if (!s.subject) return false;
    const slotKey = `${dateKey}-${s.subject.id}`;
    return todayAttendance[slotKey];
  }).length;

  return (
    <>
      <DemoBanner isDemo={student?.isDemo || false} />
      {!isSleepWarningLoading && sleepWarning && (
        <div className="mb-2 overflow-hidden rounded-xl border border-violet-200/60 bg-gradient-to-br from-violet-50 to-indigo-50 dark:border-violet-500/20 dark:from-violet-950/40 dark:to-indigo-950/30 shadow-sm">
          <div className="flex gap-2 px-3 py-2">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-violet-100 dark:bg-violet-900/50">
              <Moon className="h-5 w-5 text-violet-600 dark:text-violet-400" />
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-semibold leading-tight text-violet-900 dark:text-violet-100">
                Only {sleepWarning.hours > 0
                  ? `${sleepWarning.hours}h${sleepWarning.minutes > 0 ? ` ${sleepWarning.minutes}m` : ""}`
                  : `${sleepWarning.minutes}m`}{" "}
                until first lecture
              </p>
              <p className="text-xs leading-snug text-violet-700/90 dark:text-violet-300/90 line-clamp-2">
                Less than your usual sleep. Rest up.
              </p>
            </div>
          </div>
        </div>
      )}
      <div className="flex h-full min-w-0 flex-col overflow-hidden pb-2">
        {/* Header - matching timetable style */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-lg font-semibold">
              Hi, {student?.isDemo ? "Demo User" : (student?.name?.split(" ").slice(0, 2).join(" ") || student?.name || "")}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <button className="p-2 rounded-lg bg-secondary/50 transition-colors">
                  <CalendarSearch className="w-4 h-4 text-muted-foreground" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0 bg-popover border-border z-50" align="end">
                <CalendarComponent
                  mode="single"
                  selected={selectedDate}
                  onSelect={handleDateSelect}
                  initialFocus
                  className="pointer-events-auto"
                />
              </PopoverContent>
            </Popover>
            {!isSelectedToday && (
              <button
                onClick={goToToday}
                className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Sun className="w-3.5 h-3.5" />
                Today
              </button>
            )}
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0 flex-1 flex flex-col overflow-hidden">
          <TabsList className="relative grid w-full grid-cols-3 p-1 gap-1 h-11 rounded-2xl border border-white/20 dark:border-white/10 bg-white/20 dark:bg-black/20 backdrop-blur-3xl shadow-[inset_0_0_20px_rgba(255,255,255,0.05)] dark:shadow-[inset_0_0_20px_rgba(0,0,0,0.2)]">
            <div
              className="absolute top-1 bottom-1 left-0.5 rounded-3xl bg-white/80 dark:bg-white/10 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.1)] dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.3)] backdrop-blur-xl border border-white/20 transition-all duration-300 ease-spring"
              style={{
                width: "calc((100% - 4px) / 3)",
                transform: `translateX(${activeTab === "schedule" ? "0%" : activeTab === "lab-tutorial" ? "100%" : "200%"})`
              }}
            />
            <TabsTrigger
              value="schedule"
              className="relative z-10 rounded-3xl text-xs font-bold transition-colors duration-200 bg-transparent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground/70 outline-none hover:text-foreground px-1"
            >
              Schedule
            </TabsTrigger>
            <TabsTrigger
              value="lab-tutorial"
              className="relative z-10 rounded-3xl text-xs font-bold transition-colors duration-200 bg-transparent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground/70 outline-none hover:text-foreground px-1"
            >
              Lab & Tut
            </TabsTrigger>
            <TabsTrigger
              value="subjects"
              className="relative z-10 rounded-3xl text-xs font-bold transition-colors duration-200 bg-transparent data-[state=active]:text-foreground data-[state=inactive]:text-muted-foreground/70 outline-none hover:text-foreground px-1"
            >
              Subjects
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="schedule"
            className="mt-3 min-w-0 flex-1 overflow-y-auto overflow-x-hidden space-y-3 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200"
            onTouchStart={swipeHandlers.onTouchStart}
            onTouchMove={swipeHandlers.onTouchMove}
            onTouchEnd={swipeHandlers.onTouchEnd}
          >
            <div className="flex items-center justify-between gap-1 bg-secondary/30 dark:bg-neutral-800/30 rounded-full px-1 py-0.5">
              <button
                onClick={() => navigateDate("prev")}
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
                  onClick={() => navigateDate("next")}
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-muted/50"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                {!isBeforeStartDate && (
                  <>
                    <button
                      onClick={() => {
                        setNoticePreselectedSubject(null);
                        setCreateNoticeDialogOpen(true);
                      }}
                      className="w-9 h-9 rounded-full flex items-center justify-center bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/20 active:scale-[0.95] transition-all"
                      title="Urgent notice for class"
                      aria-label="Urgent notice for class"
                    >
                      <BellRing className="w-4 h-4 stroke-[2.25]" />
                    </button>
                    <button
                      onClick={() => setAddClassDialogOpen(true)}
                      className="h-9 pl-2.5 pr-3 rounded-full flex items-center gap-1.5 bg-neutral-900/80 dark:bg-neutral-900/80 text-white border border-neutral-700/50 dark:border-neutral-500/30 backdrop-blur-md hover:bg-neutral-800/90 dark:hover:bg-neutral-800/90 active:scale-[0.98] transition-all shadow-lg hover:shadow-xl font-medium text-xs"
                      title="Add a class"
                    >
                      <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Add class</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Unseen Urgent Notices on Home */}
            {activeNotices
              .filter((n) => !dismissedNoticeIds.includes(n.id))
              .map((notice) => (
                <NoticeCard
                  key={notice.id}
                  notice={notice}
                  subject={enrolledSubjects.find((s) => s.id === notice.subjectId)}
                  onDismiss={(id) => {
                    markNoticeSeen(id);
                    setDismissedNoticeIds((prev) => [...prev, id]);
                  }}
                  onReport={async (n) => {
                    const res = await reportNotice({ noticeId: n.id });
                    if (res.isHidden) {
                      setDismissedNoticeIds((prev) => [...prev, n.id]);
                      setActiveNotices((prev) => prev.filter((item) => item.id !== n.id));
                    }
                    toast.success(res.message);
                  }}
                />
              ))}

            <PollsHomeEntry
              polls={polls}
              onOpenSheet={openPollsSheet}
              onPlanLeave={() => setLeavePlannerOpen(true)}
              showPlacements={Boolean(student) && !student?.isDemo}
            />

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
                    // Loading skeleton - matches card layout (5 items)
                    Array.from({ length: 5 }).map((_, index) => (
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
                    ))
                  ) : (
                    fullSchedule.map((slot, index) => {
                      // Handle both standard and custom time formats
                      const timeStart = slot.startTime || (slot.time ? slot.time.split(" - ")[0] : "");
                      const timeEnd = slot.endTime || (slot.time ? slot.time.split(" - ")[1] : "");
                      // Parse hour from 24-hour format (only for slots with time)
                      const startHour = timeStart ? parseInt(timeStart.split(":")[0]) : null;
                      const isCurrent = isSelectedToday && startHour !== null && startHour === currentHour;
                      const isExtraClass = slot.isExtraClass === true;
                      // Position in the extra classes list (for deletion). Read from the slot
                      // itself so it stays correct even though fullSchedule is trimmed for display.
                      const extraClassIndex = isExtraClass ? (slot.extraListIndex ?? -1) : -1;

                      // Show a divider before the first afternoon slot (only when the day
                      // also has morning slots), separating the morning and afternoon blocks.
                      const showAfternoonDivider = firstAfternoonIndex > 0 && index === firstAfternoonIndex;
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
                        const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
                        const slotStart = (sl: ScheduleSlot) => sl.startTime || (sl.time ? sl.time.split(" - ")[0] : "");
                        const slotEnd = (sl: ScheduleSlot) => sl.endTime || (sl.time ? sl.time.split(" - ")[1] : "");
                        const prev = fullSchedule[index - 1];
                        const next = fullSchedule[index + 1];
                        const fromMin = prev?.subject && slotEnd(prev) ? toMin(slotEnd(prev)) : toMin(timeStart);
                        const toMinEnd = next?.subject && slotStart(next) ? toMin(slotStart(next)) : toMin(timeEnd);
                        const gapMin = Math.max(0, toMinEnd - fromMin);
                        const gapHours = Math.round(gapMin / 30) / 2; // nearest 0.5 h
                        const gapLabel = gapHours >= 1
                          ? `${gapHours} ${gapHours === 1 ? "hr" : "hrs"}`
                          : `${Math.max(5, Math.round(gapMin / 5) * 5)} min`;
                        // 30 min -> ~38px, 1 h -> ~50px, 2 h -> ~74px, capped so a whole free afternoon can't swallow the screen.
                        const gapHeight = Math.round(Math.min(96, 26 + gapMin * 0.4));
                        return (
                          <Fragment key={index}>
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
                          slot.isCustom
                        );
                      // For lab/tutorial slots, use lab/tut specific stats; otherwise use overall stats
                      let percent = 0;
                      let needsAttention = false;
                      if (slot.type === "lab" || slot.type === "tutorial") {
                        // Use lab/tutorial specific stats
                        const labTutStat = labTutStats[slot.subject.id];
                        if (labTutStat) {
                          percent = labTutStat.percentage || 0;
                          const minRequired = subjectMinAttendance[slot.subject.id] ?? slot.subject.minimumCriteria ?? 75;
                          needsAttention = percent < minRequired;
                        } else {
                          // Fallback to overall stats if lab/tut stats not available
                          const { percent: overallPercent, needsAttention: overallNeedsAttention } = getSubjectAttendanceInfo(slot.subject.id);
                          percent = overallPercent;
                          needsAttention = overallNeedsAttention;
                        }
                      } else {
                        // Use overall stats for regular lectures
                        const { percent: overallPercent, needsAttention: overallNeedsAttention } = getSubjectAttendanceInfo(slot.subject.id);
                        percent = overallPercent;
                        needsAttention = overallNeedsAttention;
                      }
                      // Check if this specific slot is being saved
                      const isSaving = isSlotSaving(
                        slot.subject.id,
                        slot.slotIndex,
                        slot.startTime,
                        slot.endTime,
                        isExtraClass,
                        isExtraClass ? slot.extraClassIndex : undefined
                      );

                      return (
                        <Fragment key={index}>
                        {afternoonDivider}
                        <div
                          className="relative flex items-stretch gap-2 min-h-[64px] transition-all duration-300"
                        >


                          {/* Dot */}
                          <div className="flex flex-col items-center w-2.5 flex-shrink-0 relative ml-[1px]">
                            <div className="flex-1" />
                            <div
                              className={cn(
                                "flex-shrink-0 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 transition-all",
                                status === 'present' ? "w-2.5 h-2.5 rounded-full bg-emerald-500" :
                                  status === 'absent' ? "w-2.5 h-2.5 rounded-full bg-destructive" :
                                    status === 'cancelled' ? "w-2.5 h-2.5 rounded-full bg-muted-foreground" :
                                      isCurrent ? "w-3 h-3 rounded-full bg-primary" :
                                        "w-2.5 h-2.5 rounded-full bg-neutral-500"
                              )}
                            >
                            </div>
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
                                  isCurrent && "text-primary"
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
                              status === 'cancelled'
                                ? "border border-dashed border-muted-foreground/30 bg-muted/30"
                                : isCurrent
                                  ? "border-2 border-primary/50 shadow-[0_0_20px_rgba(99,102,241,0.15)]"
                                  : needsAttention
                                    ? "border border-red-500/30 bg-gradient-to-br from-red-500/5 to-transparent shadow-[0_4px_20px_-4px_rgba(239,68,68,0.1)] relative group"

                                    : "border border-border"
                            )}>
                              {/* Subject info */}
                              <div className={cn(
                                "flex items-start justify-between gap-1.5 mb-1.5",
                                status === 'cancelled' && "opacity-50"
                              )}>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-1.5 mb-0.5">
                                    <p className={cn(
                                      "text-xs font-medium truncate",
                                      status === 'cancelled' && "line-through decoration-muted-foreground/50"
                                    )}>{slot.subject.name}</p>
                                    {/* Lab/Tutorial badge */}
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
                                    setNoticePreselectedSubject(slot.subject);
                                    setCreateNoticeDialogOpen(true);
                                  }}
                                  className="w-6 h-6 rounded-full flex items-center justify-center text-muted-foreground hover:text-red-500 hover:bg-red-500/10 active:scale-[0.92] transition-all"
                                  title="Notify class about this lecture"
                                  aria-label={`Notify class about ${slot.subject.name}`}
                                >
                                  <BellRing className="w-3.5 h-3.5" />
                                </button>
                                {/* Cancelled badge or Attendance percentage badge */}
                                {status === 'cancelled' ? (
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
                                        : "bg-gradient-to-r from-primary/10 to-blue-500/10"
                                  )}>
                                    <span className={cn(
                                      "text-xs font-bold tabular-nums",
                                      needsAttention
                                        ? "text-destructive"
                                        : percent >= 85
                                          ? "text-emerald-600"
                                          : "text-primary"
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
                                  onClick={() => handleMarkAttendance(
                                    index,
                                    slot.subject!.id,
                                    "present",
                                    isExtraClass ? null : slot.slotIndex,
                                    isExtraClass ? undefined : slot.startTime,
                                    isExtraClass ? undefined : slot.endTime,
                                    isExtraClass,
                                    isExtraClass ? slot.extraClassIndex : undefined
                                  )}
                                  disabled={isSaving || isFutureDate}
                                  className={cn(
                                    "flex-1 h-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center gap-0.5",
                                    status === 'present'
                                      ? "bg-emerald-500 text-white"
                                      : "bg-secondary disabled:opacity-40"
                                  )}
                                >
                                  {isSaving && savingState?.action === 'present' ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                  ) : (
                                    <Check className="w-2.5 h-2.5" />
                                  )}
                                  Present
                                </button>
                                <button
                                  onClick={() => handleMarkAttendance(
                                    index,
                                    slot.subject!.id,
                                    "absent",
                                    isExtraClass ? null : slot.slotIndex,
                                    isExtraClass ? undefined : slot.startTime,
                                    isExtraClass ? undefined : slot.endTime,
                                    isExtraClass,
                                    isExtraClass ? slot.extraClassIndex : undefined
                                  )}
                                  disabled={isSaving}
                                  className={cn(
                                    "flex-1 h-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center gap-0.5",
                                    status === 'absent'
                                      ? "bg-destructive text-white"
                                      : "bg-secondary disabled:opacity-40"
                                  )}
                                >
                                  {isSaving && savingState?.action === 'absent' ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                  ) : (
                                    <X className="w-2.5 h-2.5" />
                                  )}
                                  Absent
                                </button>
                                {isExtraClass ? (
                                  <button
                                    onClick={() => handleDeleteExtraClass(slot.subject!.id, extraClassIndex, slot.extraClassIndex)}
                                    disabled={deletingExtraClass?.subjectId === slot.subject!.id && deletingExtraClass?.index === extraClassIndex}
                                    className={cn(
                                      "h-7 w-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center",
                                      "bg-destructive/10 hover:bg-destructive/20 text-destructive border border-destructive/20",
                                      deletingExtraClass?.subjectId === slot.subject!.id && deletingExtraClass?.index === extraClassIndex && "opacity-50"
                                    )}
                                    title="Delete Extra Class"
                                  >
                                    {deletingExtraClass?.subjectId === slot.subject!.id && deletingExtraClass?.index === extraClassIndex ? (
                                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-2.5 h-2.5" />
                                    )}
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleMarkAttendance(
                                      index,
                                      slot.subject!.id,
                                      "cancelled",
                                      slot.slotIndex,
                                      slot.startTime,
                                      slot.endTime,
                                      false
                                    )}
                                    disabled={isSaving}
                                    className={cn(
                                      "h-7 w-7 rounded-md text-[10px] font-medium transition-all flex items-center justify-center",
                                      status === 'cancelled'
                                        ? "bg-muted-foreground text-white"
                                        : "bg-secondary"
                                    )}
                                    title="Cancelled"
                                  >
                                    {isSaving && savingState?.action === 'cancelled' ? (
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
                    })
                  )}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="lab-tutorial" className="mt-4 min-w-0 flex-1 overflow-y-auto overflow-x-hidden space-y-2 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200">
            {enrolledSubjects.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
                  <BookOpen className="w-6 h-6 text-muted-foreground/50" />
                </div>
                <p className="font-medium text-sm text-muted-foreground">No subjects enrolled</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">Enroll in subjects to see them here</p>
              </div>
            ) : (isLoadingLab || isLoadingTutorial || isLoadingLabTutStats) ? (
              <div className="text-center py-12">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-3 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">Loading lab & tutorial stats...</p>
              </div>
            ) : (
              (() => {
                // Get subjects that have lab/tutorial schedules
                const subjectsWithLabTut = enrolledSubjects.filter((subject) => {
                  const hasLab = labTimetable.some(slot => slot.subjectId === subject.id && slot.startTime && slot.endTime);
                  const hasTutorial = tutorialTimetable.some(slot => slot.subjectId === subject.id && slot.startTime && slot.endTime);
                  return hasLab || hasTutorial;
                });

                if (subjectsWithLabTut.length === 0) {
                  return (
                    <div className="text-center py-12">
                      <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
                        <BookOpen className="w-6 h-6 text-muted-foreground/50" />
                      </div>
                      <p className="font-medium text-sm text-muted-foreground">No labs or tutorials</p>
                      <p className="text-xs text-muted-foreground/70 mt-0.5">No subjects have lab or tutorial schedules</p>
                    </div>
                  );
                }

                return subjectsWithLabTut.map((subject) => {
                  // Get stats from backend
                  const stats = labTutStats[subject.id] || {
                    subjectId: subject.id,
                    present: 0,
                    absent: 0,
                    total: 0,
                    totalUntilEndDate: 0,
                    percentage: 0,
                    classesNeeded: 0,
                    bunkableClasses: 0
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
                      onMinChange={(val) => setSubjectMin(subject.id, val)}
                    />
                  );
                });
              })()
            )}
          </TabsContent>

          <TabsContent value="subjects" className="mt-4 min-w-0 flex-1 overflow-y-auto overflow-x-hidden space-y-2 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200">
            {enrolledSubjects.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center mx-auto mb-3">
                  <BookOpen className="w-6 h-6 text-muted-foreground/50" />
                </div>
                <p className="font-medium text-sm text-muted-foreground">No subjects enrolled</p>
                <p className="text-xs text-muted-foreground/70 mt-0.5">Enroll in subjects to see them here</p>
              </div>
            ) : (
              <>
                <div className="sticky top-0 z-10 pt-0 pb-2 mb-2 bg-background/90 dark:bg-background/85 backdrop-blur-md border-b border-border/40">
                  <div className="flex items-center gap-2">
                    <div
                      className="relative flex-1 grid grid-cols-2 p-1 gap-1 h-10 min-h-10 rounded-2xl border border-white/20 dark:border-white/10 bg-white/20 dark:bg-black/20 backdrop-blur-3xl shadow-[inset_0_0_20px_rgba(255,255,255,0.05)] dark:shadow-[inset_0_0_20px_rgba(0,0,0,0.2)]"
                      role="group"
                      aria-label="Choose attendance source"
                    >
                      <div
                        className="absolute top-1 bottom-1 left-0.5 rounded-3xl bg-white/80 dark:bg-white/10 shadow-[0_4px_20px_-2px_rgba(0,0,0,0.1)] dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.3)] backdrop-blur-xl border border-white/20 transition-all duration-300 ease-spring pointer-events-none"
                        style={{
                          width: "calc((100% - 4px) / 2)",
                          transform: `translateX(${subjectsAttendanceView === "total" ? "0%" : "100%"})`,
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setSubjectsAttendanceView("total")}
                        className={cn(
                          "relative z-10 rounded-3xl text-xs font-bold transition-colors duration-200 px-1",
                          subjectsAttendanceView === "total"
                            ? "text-foreground"
                            : "text-muted-foreground/70 hover:text-foreground"
                        )}
                      >
                        My tracking
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubjectsAttendanceView("official")}
                        className={cn(
                          "relative z-10 rounded-3xl text-xs font-bold transition-colors duration-200 flex items-center justify-center gap-1 px-1",
                          subjectsAttendanceView === "official"
                            ? "text-foreground"
                            : "text-muted-foreground/70 hover:text-foreground"
                        )}
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 opacity-90" aria-hidden />
                        Institute
                      </button>
                    </div>
                    <Popover>
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          className="h-10 w-10 shrink-0 rounded-2xl border border-white/20 dark:border-white/10 bg-white/20 dark:bg-black/20 backdrop-blur-3xl flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors shadow-[inset_0_0_20px_rgba(255,255,255,0.05)] dark:shadow-[inset_0_0_20px_rgba(0,0,0,0.2)]"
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
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLeavePlannerOpen(true)}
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
                      total: 0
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
                        onMinChange={(val) => setSubjectMin(subject.id, val)}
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
            )}
          </TabsContent>
        </Tabs>
      </div>

      <WidgetLaunchPopup open={widgetPromoOpen} onClose={() => setWidgetPromoOpen(false)} />
      <PollsSheet
        open={pollsSheetOpen}
        view={pollsSheetView}
        onOpenChange={setPollsSheetOpen}
        onViewChange={setPollsSheetView}
        polls={polls}
        subjects={enrolledSubjects}
        suggestedSubjectId={suggestedPollSubjectId}
        isDemo={Boolean(student?.isDemo)}
        onReport={setReportingPoll}
        onDelete={setDeletingPoll}
      />
      <PollActionDialogs
        reporting={reportingPoll}
        deleting={deletingPoll}
        onDismissReport={() => setReportingPoll(null)}
        onDismissDelete={() => setDeletingPoll(null)}
        onReport={polls.report}
        onDelete={polls.remove}
      />

      {/* Past Date Warning Dialog */}
      <AlertDialog open={showPastDateWarning} onOpenChange={setShowPastDateWarning}>
        <AlertDialogContent className="max-w-[90vw] md:max-w-md rounded-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">Update Past Attendance?</AlertDialogTitle>
            <AlertDialogDescription className="text-sm">
              You are about to update attendance for {format(selectedDate, "MMM d, yyyy")}.
              This will modify historical records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel onClick={() => setPendingAttendance(null)} className="h-9 text-sm">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={confirmPastDateAttendance} className="h-9 text-sm">
              Yes, Update
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <LeavePlannerSheet
        open={leavePlannerOpen}
        onOpenChange={setLeavePlannerOpen}
        subjects={enrolledSubjects}
        timetable={timetable}
        stats={Object.keys(subjectStatsToday).length > 0 ? subjectStatsToday : subjectStats}
        minimumFor={minimumFor}
        classesOn={(days) =>
          days.flatMap((day) =>
            getScheduleForDate(day, true)
              .filter((slot) => slot.subject)
              .map((slot) => ({
                date: format(day, "yyyy-MM-dd"),
                subjectId: slot.subject!.id,
                timeSlot: slot.type === "lecture" && !slot.isCustom ? slot.slotIndex : null,
                startTime: slot.startTime,
                endTime: slot.endTime,
              })),
          )
        }
      />

      {/* Add a Class Dialog */}
      <Dialog open={addClassDialogOpen} onOpenChange={setAddClassDialogOpen}>
        <DialogContent className="max-w-[90vw] md:max-w-md rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base">Add a Class</DialogTitle>
            <DialogDescription className="text-sm">
              Select a subject to add an extra class for {format(selectedDate, "MMM d, yyyy")}.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto space-y-2 py-4">
            {enrolledSubjects.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4">
                No subjects enrolled. Please enroll in subjects first.
              </p>
            ) : (() => {
              // Filter out subjects that already have an extra class added for this date
              const availableSubjects = enrolledSubjects.filter(
                subject => !extraClassesForDate.includes(subject.id)
              );

              if (availableSubjects.length === 0) {
                return (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    All subjects already have extra classes added for this date.
                  </p>
                );
              }

              return availableSubjects.map((subject) => (
                <button
                  key={subject.id}
                  onClick={() => handleAddClass(subject.id)}
                  className="w-full flex items-center gap-3 px-4 py-3 rounded-lg bg-secondary/50 hover:bg-secondary border border-border transition-all text-left"
                >
                  <div
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: `hsl(${subject.color})` }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{subject.name}</p>
                    <p className="text-xs text-muted-foreground truncate">{subject.code}</p>
                  </div>
                  <Plus className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                </button>
              ));
            })()}
          </div>
        </DialogContent>
      </Dialog>

      {/* Urgent Notice Creation Modal */}
      {student && (
        <CreateNoticeDialog
          open={createNoticeDialogOpen}
          onOpenChange={setCreateNoticeDialogOpen}
          preselectedSubject={noticePreselectedSubject}
          enrolledSubjects={enrolledSubjects}
          currentStudent={{
            id: student.id,
            name: student.name,
            rollNumber: student.rollNumber || student.sid,
            pictureUrl: student.pictureUrl,
          }}
          onNoticeCreated={(notice) => {
            setActiveNotices((prev) => [notice, ...prev]);
          }}
        />
      )}

    </>
  );
}
