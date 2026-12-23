import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LeaveIcon } from "@/components/leave/LeaveIcon";
import { UpdatesBadge } from "@/components/placements/UpdatesBadge";
import { PlacementsIcon } from "@/components/placements/PlacementsIcon";
import { CourseReviewsIcon } from "@/components/courses/CourseReviewsIcon";
import { reviewCountText } from "@/components/courses/CoursePieces";
import { fetchCourses, savedCourses, type CourseList } from "@/lib/courses";
import { cn } from "@/lib/utils";
import { fetchPlacements, savedPlacements, type PlacementList } from "@/lib/placements";
import { useUnreadTotal } from "@/lib/placementUpdates";

interface HomeShortcutsProps {
  onPlanLeave: () => void;
  /** DAU students get placements and course reviews; the demo login gets the leave planner. */
  showPlacements?: boolean;
}

const tile =
  "glass glass-clear glass-press flex h-12 min-w-0 items-center gap-2 rounded-xl border px-2 text-left transition-transform active:scale-[0.98]";

function placementsText(list: PlacementList | null): string {
  const s = list?.summary;
  if (s?.averageCtcLpa != null) return `Avg ${s.averageCtcLpa.toFixed(1)} LPA · ${s.studentsSelected} placed`;
  return s && s.studentsSelected > 0 ? `${s.studentsSelected} placed so far` : "This season";
}

const reviewsText = (list: CourseList | null) => (list && list.totalReviews > 0 ? reviewCountText(list.totalReviews) : "From students");

/**
 * The shortcuts on the home screen: this season's placements on the left, course reviews on the
 * right. The demo login has neither and gets the leave planner; everyone else still has the planner
 * above the subject list.
 */
export function HomeShortcuts({ onPlanLeave, showPlacements = false }: HomeShortcutsProps) {
  const navigate = useNavigate();
  const unread = useUnreadTotal();
  const [placementsDetail, setPlacementsDetail] = useState(() => placementsText(savedPlacements()));
  const [reviewsDetail, setReviewsDetail] = useState(() => reviewsText(savedCourses()));

  useEffect(() => {
    if (!showPlacements) return;
    let cancelled = false;
    fetchPlacements()
      .then((list) => !cancelled && setPlacementsDetail(placementsText(list)))
      .catch(() => {});
    fetchCourses()
      .then((list) => !cancelled && setReviewsDetail(reviewsText(list)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showPlacements]);

  if (!showPlacements) {
    return (
      <div className="grid gap-2">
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
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => navigate("/placements", { state: { from: "home" } })} className={cn(tile, "relative")} aria-label={`Placements, ${placementsDetail}${unread ? `, ${unread} new` : ""}`}>
        <UpdatesBadge count={unread} className="absolute -right-1.5 -top-1.5 h-5 min-w-5 text-[11px] ring-[2.5px] ring-background" />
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
    </div>
  );
}
