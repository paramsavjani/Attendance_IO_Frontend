import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { Capacitor } from "@capacitor/core";
import { trackAppEvent, useAuth } from "@/contexts/AuthContext";
import { useAttendance } from "@/contexts/AttendanceContext";
import { AppLayout } from "@/components/layout/AppLayout";
import { format, addDays } from "date-fns";
import { LabTutorialTab } from "@/components/dashboard/LabTutorialTab";
import { ScheduleTab } from "@/components/dashboard/ScheduleTab";
import { SubjectsTab } from "@/components/dashboard/SubjectsTab";
import { SleepReminderBanner } from "@/components/dashboard/SleepReminderBanner";
import { PastDateWarningDialog } from "@/components/dashboard/PastDateWarningDialog";
import { AddClassDialog } from "@/components/dashboard/AddClassDialog";
import { CalendarSearch, Sun } from "lucide-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { GlassSegmentedControl, type GlassSegment } from "@/components/subject-analysis/GlassSegmentedControl";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { API_CONFIG, getAppBuildNumber } from "@/lib/api";
import { Subject } from "@/types/attendance";
import { UrgentNotice } from "@/types/notice";
import { fetchActiveNotices, markNoticeSeen, reportNotice } from "@/lib/notices";
import { NoticeCard } from "@/components/notices/NoticeCard";
import { CreateNoticeDialog } from "@/components/notices/CreateNoticeDialog";
import { toast } from "sonner";
import { useLocation } from "react-router-dom";
import { isOverlayOpen } from "@/lib/backOverlay";
import { usePollFeed } from "@/hooks/usePollFeed";
import { useLabTutorialData } from "@/hooks/useLabTutorialData";
import { useDashboardSchedule } from "@/hooks/useDashboardSchedule";
import { useAttendanceMarking } from "@/hooks/useAttendanceMarking";
import { useOfficialAttendance } from "@/hooks/useOfficialAttendance";
import { useSleepReminder } from "@/hooks/useSleepReminder";
import { useSwipeNavigation } from "@/hooks/useSwipeNavigation";
import { LeavePlannerSheet } from "@/components/leave/LeavePlannerSheet";
import { WidgetLaunchPopup } from "@/components/widgets/WidgetLaunchPopup";
import { adoptClassCheck, canPinWidget, getWidgetCounts, refreshWidgetProgress, reportWidgetCounts, totalWidgets, updateWidget, type WidgetClass, type WidgetSubject } from "@/lib/widgetBridge";
import { PollsSheet, type PollsSheetView } from "@/components/polls/PollsSheet";
import { PollActionDialogs } from "@/components/polls/PollActionDialogs";
import type { Poll } from "@/types/poll";
import { DemoBanner } from "@/components/DemoBanner";

const HOME_TABS: GlassSegment<string>[] = [
  { value: "schedule", label: "Schedule" },
  { value: "lab-tutorial", label: "Lab & Tut" },
  { value: "subjects", label: "Subjects" },
];

/** First Play Store build (1.0.362) the widget popup is shown on; older ones get the update prompt. */
const WIDGET_POPUP_MIN_BUILD = 411;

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

  const {
    labTimetable,
    tutorialTimetable,
    labTutStats,
    isLoadingLab,
    isLoadingTutorial,
    isLoadingLabTutStats,
  } = useLabTutorialData(student, todayAttendance);

  const {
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
  } = useDashboardSchedule({
    timetable,
    enrolledSubjects,
    labTimetable,
    tutorialTimetable,
  });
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
  // If time until first lecture is less than user's sleep duration, show warning at top.
  const { sleepWarning, isSleepWarningLoading } = useSleepReminder({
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
  });

  // Swipe navigation handlers
  const swipeHandlers = useSwipeNavigation(
    () => navigateDate("next"), // Swipe left = next day
    () => navigateDate("prev")  // Swipe right = previous day
  );

  const {
    deletingExtraClass,
    showPastDateWarning,
    setShowPastDateWarning,
    setPendingAttendance,
    getAttendanceStatus,
    getSubjectAttendanceInfo,
    isSlotSaving,
    handleMarkAttendance,
    confirmPastDateAttendance,
    handleDeleteExtraClass,
  } = useAttendanceMarking({
    dateKey,
    isDemo: Boolean(student?.isDemo),
    isFutureDate,
    isPastDate,
    enrolledSubjects,
    subjectStatsToday,
    subjectMinAttendance,
    todayAttendance,
    attendanceIds,
    savingState,
    fetchAttendanceForDate,
    markAttendance,
    removeExtraClassAt,
  });

  const [activeTab, setActiveTab] = useState("schedule");

  /** Total (your tracking) vs Official (institute) — only used inside Subjects tab */
  const [subjectsAttendanceView, setSubjectsAttendanceView] = useState<"total" | "official">("total");

  // The Subjects tab's "Official" view, and the dashboard once classes are over (final attendance)
  const {
    officialStats,
    officialCutoffDate,
    isLoadingOfficial,
    officialBySubjectId,
    trackingCutoffLabel,
    instituteCutoffLabel,
  } = useOfficialAttendance(
    (activeTab === "subjects" && subjectsAttendanceView === "official") || isSemesterOver,
    trackingOfficialCutoffDate,
  );

  return (
    <>
      <DemoBanner isDemo={student?.isDemo || false} />
      {!isSleepWarningLoading && sleepWarning && <SleepReminderBanner warning={sleepWarning} />}
      <div className="-mx-4 flex h-full min-w-0 flex-col overflow-hidden px-4 pb-2">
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
                <button className="glass-btn p-2 rounded-lg transition-colors">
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
                className="glass-btn is-primary h-9 px-3 rounded-lg text-primary-foreground text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Sun className="w-3.5 h-3.5" />
                Today
              </button>
            )}
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full min-w-0 min-h-0 flex-1 flex flex-col">
          <GlassSegmentedControl label="Home" segments={HOME_TABS} value={activeTab} onChange={setActiveTab} />

          <TabsContent
            value="schedule"
            className="mt-3 min-w-0 flex-1 overflow-y-auto overflow-x-hidden space-y-3 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200"
            onTouchStart={swipeHandlers.onTouchStart}
            onTouchMove={swipeHandlers.onTouchMove}
            onTouchEnd={swipeHandlers.onTouchEnd}
          >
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

            <ScheduleTab
              selectedDate={selectedDate}
              dateKey={dateKey}
              currentHour={currentHour}
              isSelectedToday={isSelectedToday}
              isSelectedTomorrow={isSelectedTomorrow}
              isFutureDate={isFutureDate}
              isBeforeStartDate={isBeforeStartDate}
              isSemesterOver={isSemesterOver}
              classesStartDate={classesStartDate}
              classesEndDate={classesEndDate}
              fullSchedule={fullSchedule}
              firstAfternoonIndex={firstAfternoonIndex}
              isLoadingAttendance={isLoadingAttendance}
              enrolledSubjects={enrolledSubjects}
              officialStats={officialStats}
              minimumFor={minimumFor}
              showPlacements={Boolean(student) && !student?.isDemo}
              todayAttendance={todayAttendance}
              labTutStats={labTutStats}
              subjectMinAttendance={subjectMinAttendance}
              savingState={savingState}
              deletingExtraClass={deletingExtraClass}
              onNavigateDate={navigateDate}
              onOpenAddClass={() => setAddClassDialogOpen(true)}
              onOpenCreateNotice={(subject) => {
                setNoticePreselectedSubject(subject);
                setCreateNoticeDialogOpen(true);
              }}
              onPlanLeave={() => setLeavePlannerOpen(true)}
              getAttendanceStatus={getAttendanceStatus}
              getSubjectAttendanceInfo={getSubjectAttendanceInfo}
              isSlotSaving={isSlotSaving}
              onMarkAttendance={handleMarkAttendance}
              onDeleteExtraClass={handleDeleteExtraClass}
            />
          </TabsContent>

          <TabsContent value="lab-tutorial" className="mt-4 min-w-0 flex-1 overflow-y-auto overflow-x-hidden space-y-2 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200">
            <LabTutorialTab
              enrolledSubjects={enrolledSubjects}
              labTimetable={labTimetable}
              tutorialTimetable={tutorialTimetable}
              labTutStats={labTutStats}
              subjectMinAttendance={subjectMinAttendance}
              isLoading={isLoadingLab || isLoadingTutorial || isLoadingLabTutStats}
              onMinChange={setSubjectMin}
            />
          </TabsContent>

          <TabsContent value="subjects" className="-mx-4 mt-2 min-w-0 px-4 flex-1 overflow-y-auto overflow-x-hidden space-y-2 data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200">
            <SubjectsTab
              enrolledSubjects={enrolledSubjects}
              subjectsAttendanceView={subjectsAttendanceView}
              onViewChange={setSubjectsAttendanceView}
              subjectStatsToday={subjectStatsToday}
              subjectMinAttendance={subjectMinAttendance}
              onMinChange={setSubjectMin}
              officialBySubjectId={officialBySubjectId}
              officialCutoffDate={officialCutoffDate}
              isLoadingOfficial={isLoadingOfficial}
              trackingCutoffLabel={trackingCutoffLabel}
              instituteCutoffLabel={instituteCutoffLabel}
              onPlanLeave={() => setLeavePlannerOpen(true)}
            />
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

      <PastDateWarningDialog
        open={showPastDateWarning}
        onOpenChange={setShowPastDateWarning}
        selectedDate={selectedDate}
        onCancel={() => setPendingAttendance(null)}
        onConfirm={confirmPastDateAttendance}
      />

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

      <AddClassDialog
        open={addClassDialogOpen}
        onOpenChange={setAddClassDialogOpen}
        selectedDate={selectedDate}
        enrolledSubjects={enrolledSubjects}
        extraClassesForDate={extraClassesForDate}
        onAddClass={handleAddClass}
      />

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
