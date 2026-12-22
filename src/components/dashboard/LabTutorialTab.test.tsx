import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Subject, TimetableSlot } from "@/types/attendance";
import { LabTutorialTab } from "./LabTutorialTab";

const subj = (id: string, name: string, minimumCriteria?: number): Subject => ({
  id, name, code: id.toUpperCase(), color: "217 91% 60%", minimumCriteria,
});

const base = {
  labTimetable: [] as TimetableSlot[],
  tutorialTimetable: [] as TimetableSlot[],
  labTutStats: {},
  subjectMinAttendance: {},
  isLoading: false,
  onMinChange: () => {},
};

describe("LabTutorialTab", () => {
  it("renders empty state when no subjects are enrolled", () => {
    expect(renderToStaticMarkup(<LabTutorialTab {...base} enrolledSubjects={[]} />)).toContain("No subjects enrolled");
  });

  it("renders loading state while lab and tutorial data is loading", () => {
    const html = renderToStaticMarkup(<LabTutorialTab {...base} enrolledSubjects={[subj("cs101", "Algorithms")]} isLoading />);
    expect(html).toContain("Loading lab &amp; tutorial stats...");
  });

  it("renders empty schedule state when no subject has a complete lab or tutorial slot", () => {
    const html = renderToStaticMarkup(
      <LabTutorialTab
        {...base}
        enrolledSubjects={[subj("cs101", "Algorithms")]}
        labTimetable={[{ day: 0, timeSlot: null, subjectId: "cs101", startTime: "14:00", endTime: null }]}
      />,
    );
    expect(html).toContain("No labs or tutorials");
  });

  it("renders only subjects with scheduled labs or tutorials using their stats and minimum", () => {
    const html = renderToStaticMarkup(
      <LabTutorialTab
        {...base}
        enrolledSubjects={[subj("cs101", "Algorithms", 75), subj("ma101", "Calculus")]}
        tutorialTimetable={[{ day: 1, timeSlot: null, subjectId: "cs101", startTime: "10:00", endTime: "11:00" }]}
        labTutStats={{ cs101: { subjectId: "cs101", present: 3, absent: 1, total: 4, totalUntilEndDate: 10, percentage: 75, classesNeeded: 2, bunkableClasses: 0 } }}
        subjectMinAttendance={{ cs101: 90 }}
      />,
    );
    expect(html).toContain("Algorithms");
    expect(html).toContain("<span>CS101 • </span>3/4");
    expect(html).toContain('text-destructive">75%');
    expect(html).not.toContain("Calculus");
  });
});
