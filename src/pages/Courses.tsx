import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { EyeOff, Flag, Loader2, Pencil, Search as SearchIcon, Trash2, X } from "lucide-react";
import { toast } from "sonner";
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
import { card, EmptyNote, label, ListSkeleton, PageHeader } from "@/components/placements/PlacementPieces";
import { RatingBadge, reviewCountText } from "@/components/courses/CoursePieces";
import { trackAppEvent } from "@/contexts/AuthContext";
import {
  deleteCourseReview,
  fetchCourse,
  fetchCourses,
  MAX_NOTES,
  reportCourseReview,
  saveCourseReview,
  type CourseDetail,
  type CourseList,
  type CourseReview,
  type CourseSummary,
} from "@/lib/courses";
import { cn } from "@/lib/utils";

/*
 * Anonymous course reviews by students who took the course: a 1-10 rating and notes. /courses lists every course,
 * /courses/:code shows one and lets a student who took it write theirs.
 */
export default function Courses() {
  const { code } = useParams();
  return code ? <CoursePage key={code} code={code} /> : <CourseHub />;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

// ── Browse ───────────────────────────────────────────────────────────────────

type Filter = "all" | "reviewed" | "mine";

/** Search and filter, kept while a course is open so back lands on the same list. */
const hubMemory: { query: string; filter: Filter } = { query: "", filter: "all" };

function CourseHub() {
  const navigate = useNavigate();
  const [data, setData] = useState<CourseList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(hubMemory.query);
  const [filter, setFilter] = useState<Filter>(hubMemory.filter);

  useEffect(() => {
    void trackAppEvent("course_reviews_open");
    fetchCourses().then(setData).catch((e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    Object.assign(hubMemory, { query, filter });
  }, [query, filter]);

  const courses = useMemo(() => data?.courses ?? [], [data]);
  const mine = courses.filter((c) => c.access !== "NOT_TAKEN");
  const toRate = mine.filter((c) => c.access === "OPEN" && c.myRating == null).length;
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (filter === "mine" ? mine : filter === "reviewed" ? courses.filter((c) => c.reviewCount > 0) : courses).filter((c) => {
    const hay = `${c.code} ${c.name}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  // Those still to rate come first among the student's own
  if (filter === "mine") rows.sort((a, b) => Number(a.myRating != null) - Number(b.myRating != null));

  const filters: { id: Filter; name: string; count: number }[] = [
    { id: "all", name: "All", count: courses.length },
    { id: "reviewed", name: "Reviewed", count: courses.filter((c) => c.reviewCount > 0).length },
    ...(mine.length > 0 ? [{ id: "mine" as const, name: "My courses", count: mine.length }] : []),
  ];

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-8">
      <PageHeader
        title="Course reviews"
        subtitle="Anonymous, from students who took them"
        onBack={() => (window.history.length > 1 ? navigate(-1) : navigate("/search", { replace: true }))}
      />
      {error && <EmptyNote>{error}</EmptyNote>}
      {!data && !error && <ListSkeleton />}
      {data && (
        <>
          {toRate > 0 && filter !== "mine" && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("mine");
              }}
              className="flex items-center gap-3 rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-3.5 py-3 text-left active:bg-amber-300/[0.1]"
            >
              <Pencil className="h-4 w-4 shrink-0 text-amber-200" />
              <span className="text-[13px] leading-snug text-white/75">
                <span className="font-semibold text-white">
                  Rate the {toRate} {toRate === 1 ? "course" : "courses"} you took.
                </span>{" "}
                It helps juniors choose.
              </span>
            </button>
          )}
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Course name or code"
              aria-label="Search courses"
              className="h-11 w-full rounded-2xl border border-white/[0.08] bg-white/[0.035] pl-10 pr-9 text-[14px] text-white outline-none placeholder:text-white/35 focus:border-amber-300/40"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/45">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex gap-1.5">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                  filter === f.id ? "border-white bg-white text-black" : "border-white/[0.08] bg-white/[0.035] text-white/60",
                )}
              >
                {f.name}
                <span className="ml-1.5 tabular-nums opacity-50">{f.count}</span>
              </button>
            ))}
          </div>
          {rows.length > 0 ? (
            <div className={cn(card, "divide-y divide-white/[0.05]")}>
              {rows.map((c) => (
                <CourseRow key={c.code} course={c} onOpen={() => navigate(`/courses/${encodeURIComponent(c.code)}`)} />
              ))}
            </div>
          ) : (
            <EmptyNote>{words.length > 0 ? "No course matches that." : "No reviews yet. Be the first to write one."}</EmptyNote>
          )}
        </>
      )}
    </div>
  );
}

function CourseRow({ course: c, onOpen }: { course: CourseSummary; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-white/[0.04]">
      <RatingBadge rating={c.averageRating} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[13.5px] font-medium leading-tight">{c.name}</span>
        <span className="mt-1 block truncate text-[11.5px] text-white/45">{[c.name !== c.code && c.code, reviewCountText(c.reviewCount)].filter(Boolean).join(" · ")}</span>
      </span>
      {c.myRating != null ? (
        <span className="shrink-0 text-[11px] text-white/45">You: {c.myRating}</span>
      ) : c.access === "OPEN" ? (
        <span className="shrink-0 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11px] font-semibold text-white/80">Rate</span>
      ) : null}
    </button>
  );
}

// ── One course ───────────────────────────────────────────────────────────────

function CoursePage({ code }: { code: string }) {
  const navigate = useNavigate();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<{ kind: "delete" } | { kind: "report"; id: number } | null>(null);

  useEffect(() => {
    void trackAppEvent("course_reviews_view", { course: code });
    fetchCourse(code).then(setCourse).catch((e) => setError(errorText(e)));
  }, [code]);

  const runConfirmed = async () => {
    if (!confirm) return;
    try {
      setCourse(confirm.kind === "delete" ? await deleteCourseReview(code) : await reportCourseReview(confirm.id));
      if (confirm.kind === "delete") setEditing(false);
      toast.success(confirm.kind === "delete" ? "Your review is deleted" : "Reported. Thanks for telling us");
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const others = course?.reviews.filter((r) => !r.isMine) ?? [];
  const written = others.filter((r) => r.notes);
  const ratingOnly = others.length - written.length;

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-8">
      <PageHeader
        title={course?.name ?? code}
        subtitle={course && course.name !== course.code ? course.code : undefined}
        onBack={() => (window.history.length > 1 ? navigate(-1) : navigate("/courses", { replace: true }))}
      />
      {error && <EmptyNote>{error}</EmptyNote>}
      {!course && !error && <ListSkeleton />}
      {course && (
        <>
          {course.reviewCount > 0 && <ScoreCard course={course} />}

          {editing ? (
            <ReviewForm
              course={course}
              onSaved={(c) => {
                setCourse(c);
                setEditing(false);
                toast.success("Your review is saved");
              }}
              onCancel={() => setEditing(false)}
            />
          ) : course.myReview ? (
            <section className="space-y-2">
              <p className={label}>Your review</p>
              <ReviewCard review={course.myReview}>
                <button type="button" onClick={() => setEditing(true)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-white/70 active:bg-white/[0.08]">
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button type="button" onClick={() => setConfirm({ kind: "delete" })} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] font-medium text-white/70 active:bg-white/[0.08]">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </ReviewCard>
              {course.myReview.hidden && <p className="px-1 text-[11.5px] leading-snug text-amber-200/80">Hidden after several reports. Only you can see it.</p>}
            </section>
          ) : course.access === "OPEN" ? (
            <button type="button" onClick={() => setEditing(true)} className="h-12 w-full rounded-2xl bg-white text-[14.5px] font-semibold text-black transition-transform active:scale-[0.99]">
              Review this course
            </button>
          ) : course.access === "IN_PROGRESS" ? (
            <p className="px-1 text-[12.5px] leading-snug text-white/50">You can review this course once its classes are over.</p>
          ) : null}

          {written.length > 0 && (
            <section className="space-y-2">
              <p className={label}>What students say</p>
              {written.map((r) => (
                <ReviewCard key={r.id} review={r}>
                  <button
                    type="button"
                    disabled={r.reportedByMe}
                    onClick={() => setConfirm({ kind: "report", id: r.id })}
                    className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12px] text-white/40 active:bg-white/[0.08] disabled:active:bg-transparent"
                  >
                    <Flag className="h-3.5 w-3.5" /> {r.reportedByMe ? "Reported" : "Report"}
                  </button>
                </ReviewCard>
              ))}
            </section>
          )}
          {ratingOnly > 0 && (
            <p className="px-1 text-[12px] text-white/40">
              {ratingOnly} {written.length > 0 ? "more " : ""}
              {ratingOnly === 1 ? "student" : "students"} rated it without notes.
            </p>
          )}
          {course.reviewCount === 0 && !course.myReview && !editing && (
            <EmptyNote>{course.access === "OPEN" ? "No reviews yet. Yours would be the first." : "No reviews yet. Students who took it can add one."}</EmptyNote>
          )}
        </>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent className="max-w-[calc(100vw-2rem)] rounded-2xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.kind === "delete" ? "Delete your review?" : "Report this review?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm?.kind === "delete" ? "Your rating and notes will be removed for everyone." : "Report it if it's abusive, fake, or names someone unfairly. It's hidden after a few reports."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={runConfirmed}>{confirm?.kind === "delete" ? "Delete" : "Report"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The average, and how many gave each rating. */
function ScoreCard({ course }: { course: CourseDetail }) {
  const max = Math.max(...course.distribution, 1);
  return (
    <section className={cn(card, "flex items-center gap-5 px-4 py-4")}>
      <div className="shrink-0">
        <p className="text-[36px] font-bold leading-none tracking-tight tabular-nums">
          {course.averageRating}
          <span className="ml-0.5 text-[14px] font-semibold tracking-normal text-white/40">/10</span>
        </p>
        <p className="mt-1.5 text-[11.5px] text-white/45">{reviewCountText(course.reviewCount)}</p>
      </div>
      <div className="flex min-w-0 flex-1 gap-1" role="img" aria-label={course.distribution.map((n, i) => `${i + 1}/10: ${n}`).join(", ")}>
        {course.distribution.map((n, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <div className="flex h-12 w-full items-end">
              <div className={cn("w-full rounded-t-[3px]", n > 0 ? "bg-amber-300" : "bg-white/[0.08]")} style={{ height: n > 0 ? `${Math.max(10, (n / max) * 100)}%` : 2 }} />
            </div>
            <span className="text-[10px] tabular-nums text-white/40">{i + 1}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function ReviewCard({ review: r, children }: { review: CourseReview; children: React.ReactNode }) {
  return (
    <article className={cn(card, "px-3.5 pb-2 pt-3.5")}>
      <div className="flex items-start gap-3">
        <RatingBadge rating={r.rating} className="h-9 w-9 text-[14px]" />
        <p className={cn("min-w-0 flex-1 whitespace-pre-wrap break-words pt-1.5 text-[13.5px] leading-relaxed", r.notes ? "text-white/85" : "text-white/40")}>{r.notes ?? "No notes"}</p>
      </div>
      <div className="mt-1.5 flex items-center">
        <span className="flex-1 pl-12 text-[11.5px] text-white/40">{r.semester && `Took it in ${r.semester}`}</span>
        {children}
      </div>
    </article>
  );
}

const NOTES_HINT = "How was the course and the teaching?\nHow was the grading?\nProjects, labs, workload?\nPros and cons, and who should take it?";

function ReviewForm({ course, onSaved, onCancel }: { course: CourseDetail; onSaved: (c: CourseDetail) => void; onCancel: () => void }) {
  const [rating, setRating] = useState<number | null>(course.myReview?.rating ?? null);
  const [notes, setNotes] = useState(course.myReview?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    // Braces matter: newer Chrome returns a promise here, which React would call as the cleanup
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const save = async () => {
    if (rating == null) {
      setError("Pick a rating from 1 to 10.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(await saveCourseReview(course.code, rating, notes));
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  return (
    <section ref={ref} className={cn(card, "space-y-4 p-3.5")}>
      <fieldset>
        <legend className="text-[13.5px] font-semibold">Your rating out of 10</legend>
        <div className="mt-2.5 grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={rating === n}
              aria-label={`${n} out of 10`}
              onClick={() => {
                setRating(n);
                setError(null);
              }}
              className={cn("h-11 rounded-lg text-[14px] font-semibold tabular-nums transition-colors", rating === n ? "bg-amber-300 text-black" : "bg-white/[0.06] text-white/65 active:bg-white/[0.12]")}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-white/40">
          <span>Avoid it</span>
          <span>Take it</span>
        </div>
      </fieldset>
      <div>
        <label htmlFor="course-notes" className="text-[13.5px] font-semibold">
          Notes <span className="font-normal text-white/40">(optional)</span>
        </label>
        <textarea
          id="course-notes"
          value={notes}
          maxLength={MAX_NOTES}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={NOTES_HINT}
          rows={6}
          className="mt-2 w-full resize-y rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-3 text-[13.5px] leading-relaxed text-white outline-none placeholder:text-white/30 focus:border-amber-300/40"
        />
      </div>
      <p className="flex gap-2 text-[12px] leading-snug text-white/50">
        <EyeOff className="mt-px h-3.5 w-3.5 shrink-0" />
        Students see your rating, notes and the semester you took it, never your name. Avoid details that give you away.
      </p>
      {error && <p role="alert" className="text-[12.5px] text-rose-300">{error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="h-11 flex-1 rounded-xl border border-white/[0.08] bg-white/[0.035] text-[13.5px] font-medium active:bg-white/[0.08]">
          Cancel
        </button>
        <button type="button" onClick={save} disabled={saving} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-[13.5px] font-semibold text-black active:scale-[0.99]">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Saving…" : course.myReview ? "Save changes" : "Post anonymously"}
        </button>
      </div>
    </section>
  );
}
