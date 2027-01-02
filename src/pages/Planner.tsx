import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, Calculator, Award, CalendarClock } from "lucide-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  GlassSegmentedControl,
  type GlassSegment,
} from "@/components/subject-analysis/GlassSegmentedControl";
import { SpiCpiTab } from "@/components/planner/SpiCpiTab";
import { MarksCalculatorTab } from "@/components/planner/MarksCalculatorTab";
import { FreeSlotsTab } from "@/components/planner/FreeSlotsTab";
import { useAttendance } from "@/contexts/AttendanceContext";
import { useAuth } from "@/contexts/AuthContext";
import { API_CONFIG } from "@/lib/api";
import { readCachedJson } from "@/lib/offlineCache";
import type { TimetableSlot } from "@/types/attendance";
import {
  loadAcademicPlannerState,
  plannerScopeKey,
  saveAcademicPlannerState,
  type AcademicPlannerState,
  type LectureSlotTime,
  type SubjectMarksState,
} from "@/lib/academicPlanner";

type PlannerTab = "spi" | "marks" | "free-slots";

const PLANNER_TABS: GlassSegment<PlannerTab>[] = [
  { value: "spi", label: "SPI / CPI", icon: Award },
  { value: "marks", label: "Marks", icon: Calculator },
  { value: "free-slots", label: "Free Slots", icon: CalendarClock },
];

export default function Planner() {
  const navigate = useNavigate();
  const { student } = useAuth();
  const { enrolledSubjects, timetable } = useAttendance();

  const scopeKey = useMemo(() => plannerScopeKey(student), [student]);

  const [state, setState] = useState<AcademicPlannerState>(() =>
    loadAcademicPlannerState(scopeKey),
  );
  const [activeTab, setActiveTab] = useState<PlannerTab>("spi");

  // Reload if account changes
  useEffect(() => {
    setState(loadAcademicPlannerState(scopeKey));
  }, [scopeKey]);

  // Persist locally on every change (100% offline localStorage)
  useEffect(() => {
    saveAcademicPlannerState(scopeKey, state);
  }, [scopeKey, state]);

  // Read-only offline cache for dynamic lecture slot times and lab/tutorial timetables
  const lectureSlots = useMemo(
    () => readCachedJson<LectureSlotTime[]>(API_CONFIG.ENDPOINTS.TIME_SLOTS) ?? [],
    [],
  );
  const labTimetable = useMemo(
    () =>
      readCachedJson<{ slots?: TimetableSlot[] }>(API_CONFIG.ENDPOINTS.LAB_TIMETABLE)
        ?.slots ?? [],
    [],
  );
  const tutorialTimetable = useMemo(
    () =>
      readCachedJson<{ slots?: TimetableSlot[] }>(
        API_CONFIG.ENDPOINTS.TUTORIAL_TIMETABLE,
      )?.slots ?? [],
    [],
  );

  const handleChangeSubjectMarks = (subjectId: string, next: SubjectMarksState) => {
    setState((prev) => ({
      ...prev,
      marksBySubject: {
        ...prev.marksBySubject,
        [subjectId]: next,
      },
    }));
  };

  return (
    <div className="-mx-4 flex h-full min-w-0 flex-col overflow-hidden px-4 pb-2">
      {/* Header */}
      <div className="flex items-center gap-2 mb-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="p-1.5 hover:bg-muted rounded-lg transition-colors"
          aria-label="Go back"
        >
          <ChevronLeft className="w-5 h-5 text-muted-foreground" />
        </button>
        <div className="min-w-0">
          <h1 className="text-lg font-semibold leading-tight">Study Planner</h1>
          <p className="text-[11px] text-muted-foreground leading-tight">
            Offline only · saved on this device
          </p>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as PlannerTab)}
        className="w-full min-w-0 min-h-0 flex-1 flex flex-col"
      >
        <GlassSegmentedControl
          className="is-clear"
          label="Study Planner sections"
          segments={PLANNER_TABS}
          value={activeTab}
          onChange={setActiveTab}
        />

        <TabsContent
          value="spi"
          className="mt-3 min-w-0 flex-1 overflow-y-auto overflow-x-hidden data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200"
        >
          <SpiCpiTab
            subjects={enrolledSubjects}
            value={state.spi}
            onChange={(spi) => setState((prev) => ({ ...prev, spi }))}
          />
        </TabsContent>

        <TabsContent
          value="marks"
          className="mt-3 min-w-0 flex-1 overflow-y-auto overflow-x-hidden data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200"
        >
          <MarksCalculatorTab
            subjects={enrolledSubjects}
            marksBySubject={state.marksBySubject}
            onChangeSubject={handleChangeSubjectMarks}
          />
        </TabsContent>

        <TabsContent
          value="free-slots"
          className="mt-3 min-w-0 flex-1 overflow-y-auto overflow-x-hidden data-[state=active]:animate-in data-[state=active]:fade-in-0 data-[state=active]:slide-in-from-bottom-1 data-[state=active]:duration-200"
        >
          <FreeSlotsTab
            subjects={enrolledSubjects}
            timetable={timetable}
            labTimetable={labTimetable}
            tutorialTimetable={tutorialTimetable}
            lectureSlots={lectureSlots}
            value={state.freeSlots}
            onChange={(freeSlots) => setState((prev) => ({ ...prev, freeSlots }))}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
