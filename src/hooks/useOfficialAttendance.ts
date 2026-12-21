import { useCallback, useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import type { OfficialStat } from "@/components/attendance/FinalAttendance";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";

/** Fetches institute-official attendance stats when requested and formats cutoff labels. */
export function useOfficialAttendance(
  enabled: boolean,
  trackingOfficialCutoffDate: string | null | undefined,
) {
  const [officialStats, setOfficialStats] = useState<OfficialStat[]>([]);
  const [officialCutoffDate, setOfficialCutoffDate] = useState<string | null>(null);
  const [isLoadingOfficial, setIsLoadingOfficial] = useState(false);

  useEffect(() => {
    if (!enabled) return;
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
  }, [enabled]);

  const officialBySubjectId = useMemo(() => {
    const m = new Map<string, OfficialStat>();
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

  return {
    officialStats,
    officialCutoffDate,
    isLoadingOfficial,
    officialBySubjectId,
    trackingCutoffLabel,
    instituteCutoffLabel,
  };
}
