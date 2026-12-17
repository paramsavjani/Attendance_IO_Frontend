import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { courseCodeOf, fetchCourse, fetchCourses, type CourseDetail, type CourseList } from "@/lib/courses";
import { CourseReviewsIcon } from "./CourseReviewsIcon";

export const ratingTone = (r: number) =>
  r >= 7.5 ? "bg-emerald-400/10 text-emerald-300" : r >= 5 ? "bg-amber-400/10 text-amber-200" : "bg-rose-400/10 text-rose-300";

/** A rating out of 10 on its colour, or a dash when nobody has rated yet. */
export function RatingBadge({ rating, className }: { rating: number | null; className?: string }) {
  return (
    <span
      aria-label={rating == null ? "No rating yet" : `${rating} out of 10`}
      className={cn(
        "flex h-10 w-11 shrink-0 items-center justify-center rounded-xl text-[15px] font-bold tabular-nums",
        rating == null ? "bg-white/[0.05] text-white/30" : ratingTone(rating),
        className,
      )}
    >
      {rating ?? "–"}
    </span>
  );
}

export const reviewCountText = (n: number) => (n === 0 ? "No reviews yet" : `${n} ${n === 1 ? "review" : "reviews"}`);

const ENTRY = "flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-[hsl(0_0%_6.5%)] p-3.5 text-left transition-transform active:scale-[0.98]";

/** The search page's way into the course reviews. */
export function CourseReviewsEntry() {
  const navigate = useNavigate();
  const [data, setData] = useState<CourseList | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchCourses().then((d) => !cancelled && setData(d)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const left = data?.courses.filter((c) => c.access === "OPEN" && c.myRating == null).length ?? 0;
  return (
    <button type="button" onClick={() => navigate("/courses")} className={ENTRY}>
      <CourseReviewsIcon className="h-9 w-9" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">Course reviews</span>
        <span className="mt-1 block truncate text-[11.5px] text-white/45">
          {data && data.totalReviews > 0 ? `${reviewCountText(data.totalReviews)} from students` : "What students say before you pick"}
          {left > 0 && <span className="font-semibold text-amber-200"> · {left} for you to rate</span>}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-white/25" />
    </button>
  );
}

/** On a subject's attendance page: its course rating, opening the reviews. */
export function SubjectCourseReviews({ subjectCode }: { subjectCode: string }) {
  const navigate = useNavigate();
  const code = courseCodeOf(subjectCode);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  useEffect(() => {
    let cancelled = false;
    setCourse(null);
    fetchCourse(code).then((c) => !cancelled && setCourse(c)).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [code]);
  if (!course) return null;
  return (
    <button type="button" onClick={() => navigate(`/courses/${encodeURIComponent(code)}`)} className={ENTRY}>
      <RatingBadge rating={course.averageRating} />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-tight">Course reviews</span>
        <span className="mt-1 block truncate text-[11.5px] text-white/45">
          {course.reviewCount === 0 && course.access === "OPEN" ? "Be the first to review it" : reviewCountText(course.reviewCount)}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-white/25" />
    </button>
  );
}
