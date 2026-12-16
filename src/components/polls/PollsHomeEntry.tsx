import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { PollFeedController } from "@/hooks/usePollFeed";
import { LeaveIcon } from "@/components/leave/LeaveIcon";
import { PlacementsIcon } from "@/components/placements/PlacementsIcon";
import { CourseReviewsIcon } from "@/components/courses/CourseReviewsIcon";
import { reviewCountText } from "@/components/courses/CoursePieces";
import { fetchCourses } from "@/lib/courses";
import { fetchPlacements } from "@/lib/placements";
import { PollsIcon } from "./PollsIcon";
import type { PollsSheetView } from "./PollsSheet";

interface PollsHomeEntryProps {
  polls: PollFeedController;
  onOpenSheet: (view: PollsSheetView) => void;
  onPlanLeave: () => void;
  /** DAU students get placements and course reviews; the demo login gets the leave planner. */
  showPlacements?: boolean;
}

const tile =
  "flex h-12 min-w-0 items-center gap-2 rounded-xl border border-border/70 bg-card px-2 text-left shadow-sm transition-transform active:scale-[0.98]";

/**
 * The shortcuts on the home screen: this season's placements on the left, course reviews on the
 * right, and class polls below them (a poll waiting for your vote shows up here). The demo login has
 * neither of the first two and gets polls beside the leave planner; everyone else still has the
 * planner above the subject list.
 */
export function PollsHomeEntry({ polls, onOpenSheet, onPlanLeave, showPlacements = false }: PollsHomeEntryProps) {
  const navigate = useNavigate();
  const [placementsDetail, setPlacementsDetail] = useState("This season");
  const [reviewsDetail, setReviewsDetail] = useState("From students");

  useEffect(() => {
    if (!showPlacements) return;
    let cancelled = false;
    fetchPlacements()
      .then(({ summary }) => {
        if (cancelled) return;
        if (summary.averageCtcLpa != null) setPlacementsDetail(`Avg ${summary.averageCtcLpa.toFixed(1)} LPA · ${summary.studentsSelected} placed`);
        else if (summary.studentsSelected > 0) setPlacementsDetail(`${summary.studentsSelected} placed so far`);
      })
      .catch(() => {});
    fetchCourses()
      .then(({ totalReviews }) => {
        if (!cancelled && totalReviews > 0) setReviewsDetail(reviewCountText(totalReviews));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showPlacements]);

  const { openPolls, isLoading } = polls;
  const waiting = openPolls.filter((p) => !p.isMine && p.myOptionIds.length === 0).length;
  const openCount = openPolls.length;

  const pollsDetail = isLoading
    ? "Loading…"
    : waiting > 0
      ? `${waiting} to vote on`
      : openCount > 0
        ? `${openCount} open`
        : "Ask your class";

  const pollsTile = (
    <button type="button" onClick={() => onOpenSheet("list")} className={tile} aria-label={`Class polls, ${pollsDetail}`}>
      <PollsIcon className="h-8 w-8" />
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold">Class polls</span>
        <span className={waiting > 0 ? "block truncate text-[10.5px] font-medium text-rose-400" : "block truncate text-[10.5px] text-muted-foreground"}>
          {pollsDetail}
        </span>
      </span>
    </button>
  );

  if (!showPlacements) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {pollsTile}
        <button type="button" onClick={onPlanLeave} className={tile}>
          <LeaveIcon className="h-8 w-8" />
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold">Plan a leave</span>
            <span className="block truncate text-[10.5px] text-muted-foreground">See days off</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2 [&>:last-child]:col-span-2">
      <button type="button" onClick={() => navigate("/placements", { state: { from: "home" } })} className={tile} aria-label={`Placements, ${placementsDetail}`}>
        <PlacementsIcon className="h-8 w-8" />
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold">Placements</span>
          <span className="block truncate text-[10.5px] text-muted-foreground">{placementsDetail}</span>
        </span>
      </button>
      <button type="button" onClick={() => navigate("/courses")} className={tile} aria-label={`Course reviews, ${reviewsDetail}`}>
        <CourseReviewsIcon className="h-8 w-8" />
        <span className="min-w-0">
          <span className="block truncate text-xs font-semibold">Course reviews</span>
          <span className="block truncate text-[10.5px] text-muted-foreground">{reviewsDetail}</span>
        </span>
      </button>
      {pollsTile}
    </div>
  );
}
