import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { SavingState } from "@/components/dashboard/ScheduleSlotRow";
import type { SubjectAttendanceStat } from "@/components/dashboard/SubjectsTab";
import { trackAppEvent } from "@/contexts/AuthContext";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { maybeAskForReview } from "@/lib/in-app-review";
import { refreshWidgetProgress } from "@/lib/widgetBridge";
import type { Subject } from "@/types/attendance";

type AttendanceMark = "present" | "absent" | "cancelled" | null;

interface PendingAttendance {
  subjectId: string;
  status: "present" | "absent" | "cancelled";
  timeSlot?: number | null;
  startTime?: string;
  endTime?: string;
}

interface UseAttendanceMarkingParams {
  dateKey: string;
  isDemo: boolean;
  isFutureDate: boolean;
  isPastDate: boolean;
  enrolledSubjects: Subject[];
  subjectStatsToday: Record<string, SubjectAttendanceStat>;
  subjectMinAttendance: Record<string, number>;
  todayAttendance: Record<string, AttendanceMark>;
  attendanceIds: Record<string, number | null>;
  savingState: SavingState | null;
  fetchAttendanceForDate: (date: string) => Promise<void>;
  markAttendance: (
    subjectId: string,
    date: string,
    status: "present" | "absent" | "cancelled",
    timeSlot?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number,
  ) => Promise<void>;
  removeExtraClassAt: (targetDateKey: string, listIndex: number) => void;
}

/** Handles attendance fetching per date, slot status/saving lookups, marking, past-date confirmation, and extra-class deletion. */
export function useAttendanceMarking({
  dateKey,
  isDemo,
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
}: UseAttendanceMarkingParams) {
  const [deletingExtraClass, setDeletingExtraClass] = useState<{ subjectId: string; index: number } | null>(null);
  const [showPastDateWarning, setShowPastDateWarning] = useState(false);
  const [pendingAttendance, setPendingAttendance] = useState<PendingAttendance | null>(null);

  useEffect(() => {
    fetchAttendanceForDate(dateKey);
  }, [dateKey, fetchAttendanceForDate]);

  // Helper to get attendance status with fallback to old format
  const getAttendanceStatus = (
    subjectId: string,
    slotIndex?: number | null,
    startTime?: string,
    endTime?: string,
    isCustom?: boolean,
  ) => {
    const fallbackKey = `${dateKey}-${subjectId}`; // Old format for backward compatibility

    let slotKey: string;
    if (slotIndex !== null && slotIndex !== undefined && !isCustom) {
      slotKey = `${dateKey}-${subjectId}-slot${slotIndex}`;
    } else if (startTime && endTime && isCustom) {
      slotKey = `${dateKey}-${subjectId}-${startTime}-${endTime}`;
    } else {
      slotKey = fallbackKey;
    }

    return todayAttendance[slotKey] || todayAttendance[fallbackKey] || null;
  };

  const getSubjectAttendanceInfo = (subjectId: string) => {
    const stats = subjectStatsToday[subjectId];
    const subject = enrolledSubjects.find((s) => s.id === subjectId);
    // Use ?? instead of || to respect 0 as a valid value
    const minRequired = subjectMinAttendance[subjectId] ?? subject?.minimumCriteria ?? 75;

    let percent = 0;
    if (stats && stats.total > 0) {
      percent = (stats.present / stats.total) * 100;
    }

    const needsAttention = percent < minRequired;

    return { percent, needsAttention, minRequired };
  };

  const isSlotSaving = (
    subjectId: string,
    slotIndex?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number,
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

    if (slotIndex !== null && slotIndex !== undefined) {
      return savingState.timeSlot === slotIndex;
    } else if (startTime && endTime) {
      return savingState.startTime === startTime && savingState.endTime === endTime;
    } else {
      return !savingState.timeSlot && !savingState.startTime && !savingState.endTime;
    }
  };

  const handleMarkAttendance = async (
    _index: number,
    subjectId: string,
    status: "present" | "absent" | "cancelled",
    timeSlot?: number | null,
    startTime?: string,
    endTime?: string,
    isExtraClass?: boolean,
    extraClassIndex?: number,
  ) => {
    // Future classes can be planned absent or cancelled; present has to wait for the class to happen.
    if (isFutureDate) {
      if (status === "present") {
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
    if (status === "present" && !isDemo) void maybeAskForReview(trackAppEvent);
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
        false, // Past date attendance is not for extra classes
      );
      setPendingAttendance(null);
    }
    setShowPastDateWarning(false);
  };

  // listIndex = index in extraClassesForDate (for removing from list); extraClassIndexForKey = per-subject index (for slot key)
  const handleDeleteExtraClass = async (
    subjectId: string,
    listIndex: number,
    extraClassIndexForKey: number,
  ) => {
    setDeletingExtraClass({ subjectId, index: listIndex });

    try {
      const slotKey = `${dateKey}-${subjectId}-extra-${extraClassIndexForKey}`;
      const attendanceId = attendanceIds[slotKey];

      if (attendanceId) {
        try {
          const deleteResponse = await authenticatedFetch(
            API_CONFIG.ENDPOINTS.DELETE_ATTENDANCE(attendanceId.toString()),
            { method: "DELETE" },
          );

          if (!deleteResponse.ok) {
            throw new Error("Failed to delete attendance");
          }
        } catch (error) {
          console.error("Error deleting attendance:", error);
          toast.error("Failed to delete attendance record");
          // Continue to remove from UI even if backend deletion fails
        }
      }

      removeExtraClassAt(dateKey, listIndex);
      toast.success("Extra class removed");
      await fetchAttendanceForDate(dateKey);
    } finally {
      setDeletingExtraClass(null);
    }
  };

  return {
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
  };
}
