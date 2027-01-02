import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { ChevronRight, Flag, Pencil, Search as SearchIcon, Trash2, X } from "lucide-react";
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
import { GlassSegmentedControl, type GlassSegment } from "@/components/subject-analysis/GlassSegmentedControl";
import { RatingBadge, reviewCountText } from "@/components/courses/CoursePieces";
import { ReviewForm } from "@/components/courses/ReviewForm";
import { trackAppEvent } from "@/contexts/AuthContext";
import {
  courseOrder,
  deleteCourseReview,
  fetchCourse,
  fetchCourses,
  QUICK_QUESTIONS,
  reportCourseReview,
  type CourseDetail,
  type CourseList,
  type CourseReview,
  type CourseSort,
  type CourseSummary,
} from "@/lib/courses";
import { writeReviewDraft } from "@/lib/reviewDrafts";
import { cn } from "@/lib/utils";

/*
 * Anonymous course reviews by students who took the course: a 1-10 rating, quick answers and notes. /courses lists
 * every course, /courses/:code shows one and lets a student who took it write theirs.
 */
export default function Courses() {
  const { code } = useParams();
  return code ? <CoursePage key={code} code={code} /> : <CourseHub />;
}

/** Rating one course after another: the codes still to rate, and which one is open. Travels in the history state. */
type RatingRun = { codes: string[]; at: number };

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

// ── Browse ───────────────────────────────────────────────────────────────────

type Filter = "all" | "reviewed" | "mine";

const SORTS: { value: CourseSort; label: string }[] = [
  { value: "top", label: "Top rated" },
  { value: "reviews", label: "Most reviewed" },
  { value: "low", label: "Lowest" },
  { value: "name", label: "A to Z" },
];

/** The list, its search, filter, sort and scroll, kept while a course is open so back lands on the same spot. */
const hubMemory: { data: CourseList | null; query: string; filter: Filter; sort: CourseSort; scrollTop: number } = {
  data: null,
  query: "",
  filter: "all",
  sort: "top",
  scrollTop: 0,
};

/** The page scrolls inside the layout's container, not the window. */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}

function CourseHub() {
  const navigate = useNavigate();
  // Back from a course (POP) shows the list exactly as it was while fresh ratings load.
  const returning = useNavigationType() === "POP" && hubMemory.data != null;
  const rootRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<CourseList | null>(returning ? hubMemory.data : null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState(hubMemory.query);
  const [filter, setFilter] = useState<Filter>(hubMemory.filter);
  const [sort, setSort] = useState<CourseSort>(hubMemory.sort);

  useEffect(() => {
    void trackAppEvent("course_reviews_open");
    fetchCourses().then(setData).catch((e) => !returning && setError(errorText(e)));
    // Only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    const el = returning && hubMemory.scrollTop ? scrollParent(rootRef.current) : null;
    if (el) el.scrollTop = hubMemory.scrollTop;
    // Only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    Object.assign(hubMemory, { query, filter, sort });
  }, [query, filter, sort]);

  const courses = useMemo(() => data?.courses ?? [], [data]);
  const mine = courses.filter((c) => c.access !== "NOT_TAKEN");
  const toRate = mine.filter((c) => c.access === "OPEN" && c.myRating == null).map((c) => c.code);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = (filter === "mine" ? mine : filter === "reviewed" ? courses.filter((c) => c.reviewCount > 0) : courses).filter((c) => {
    const hay = `${c.code} ${c.name}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  rows.sort(courseOrder(courses, sort));

  const ranked = filter !== "mine" && sort !== "name";
  const split = (first: string, second: string, isFirst: (c: CourseSummary) => boolean) => [
    { title: first, rows: rows.filter(isFirst) },
    { title: second, rows: rows.filter((c) => !isFirst(c)) },
  ];
  const sections = (
    filter === "mine"
      ? split("Still to rate", "Others you took", (c) => c.access === "OPEN" && c.myRating == null)
      : ranked
        ? split("", "No reviews yet", (c) => c.reviewCount > 0)
        : [{ title: "", rows }]
  ).filter((section) => section.rows.length > 0);

  const open = (code: string, run?: RatingRun) => {
    Object.assign(hubMemory, { data, scrollTop: scrollParent(rootRef.current)?.scrollTop ?? 0 });
    navigate(`/courses/${encodeURIComponent(code)}`, { state: { run } });
  };
  /** Starts with the given course and goes on to the others. */
  const rate = (first: string) => open(first, { codes: [first, ...toRate.filter((code) => code !== first)], at: 0 });

  const filters: GlassSegment<Filter>[] = [
    { value: "all", label: "All", count: courses.length },
    { value: "reviewed", label: "Reviewed", count: courses.filter((c) => c.reviewCount > 0).length },
    ...(mine.length > 0 ? [{ value: "mine" as const, label: "My courses", count: mine.length }] : []),
  ];

  return (
    <div ref={rootRef} className="flex flex-1 flex-col gap-3.5 pb-8">
      <PageHeader
        title="Course reviews"
        subtitle="Anonymous, from students who took them"
        onBack={() => (window.history.length > 1 ? navigate(-1) : navigate("/search", { replace: true }))}
      />
      {error && <EmptyNote>{error}</EmptyNote>}
      {!data && !error && <ListSkeleton />}
      {data && (
        <>
          {toRate.length > 0 && (
            <button
              type="button"
              onClick={() => rate(toRate[0])}
              className="flex items-center gap-3 rounded-2xl border border-amber-300/15 bg-amber-300/[0.06] px-3.5 py-3 text-left active:bg-amber-300/[0.1]"
            >
              <Pencil className="h-4 w-4 shrink-0 text-amber-200" />
              <span className="min-w-0 flex-1 text-[13px] leading-snug text-white/75">
                <span className="font-semibold text-white">
                  Rate the {toRate.length} {toRate.length === 1 ? "course" : "courses"} you took.
                </span>{" "}
                A few taps each, and it helps juniors choose.
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-white/35" />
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
          <GlassSegmentedControl label="Courses to show" segments={filters} value={filter} onChange={setFilter} />
          <ChoiceChips label="Sort courses" options={SORTS} value={sort} onChange={setSort} />
          {rows.length > 0 ? (
            sections.map((section, i) => (
              <section key={section.title} className="space-y-2">
                {section.title && <p className={label}>{section.title}</p>}
                {i === 0 && ranked && sort !== "reviews" && section.rows[0].reviewCount > 0 && (
                  <p className="px-1 text-[11.5px] text-white/40">Courses with more reviews count for more.</p>
                )}
                <div className={cn(card, "divide-y divide-white/[0.05]")}>
                  {section.rows.map((c, at) => (
                    <CourseRow
                      key={c.code}
                      course={c}
                      rank={ranked && i === 0 && c.reviewCount > 0 && words.length === 0 ? at + 1 : undefined}
                      onOpen={() => open(c.code)}
                      onRate={() => rate(c.code)}
                    />
                  ))}
                </div>
              </section>
            ))
          ) : (
            <EmptyNote>{words.length > 0 ? "No course matches that." : "No reviews yet. Be the first to write one."}</EmptyNote>
          )}
        </>
      )}
    </div>
  );
}

/** A row of small choices, one of them on. */
function ChoiceChips<T extends string>({ label: name, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (value: NoInfer<T>) => void }) {
  return (
    <div role="group" aria-label={name} className="scrollbar-hide -mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-8 shrink-0 rounded-full border px-3 text-[12px] font-medium transition-colors",
            value === o.value ? "border-white/25 bg-white/[0.12] text-white" : "border-white/[0.08] text-white/55 active:bg-white/[0.06]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function CourseRow({ course: c, rank, onOpen, onRate }: { course: CourseSummary; rank?: number; onOpen: () => void; onRate: () => void }) {
  return (
    <div className="flex items-center">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 px-3.5 py-3 text-left active:bg-white/[0.04]">
        {rank != null && <span className={cn("-mr-1 w-5 shrink-0 text-center text-[13px] font-semibold tabular-nums", rank <= 3 ? "text-white" : "text-white/35")}>{rank}</span>}
        <RatingBadge rating={c.averageRating} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13.5px] font-medium leading-tight">{c.name}</span>
          <span className="mt-1 block truncate text-[11.5px] text-white/45">{[c.name !== c.code && c.code, reviewCountText(c.reviewCount)].filter(Boolean).join(" · ")}</span>
        </span>
        {c.myRating != null && <span className="shrink-0 text-[11px] text-white/45">You: {c.myRating}</span>}
      </button>
      {c.access === "OPEN" && c.myRating == null && (
        <button type="button" onClick={onRate} aria-label={`Rate ${c.name}`} className="group shrink-0 self-stretch pl-1 pr-3.5">
          <span className="block rounded-full bg-white/[0.08] px-3 py-1.5 text-[11.5px] font-semibold text-white/85 group-active:bg-white/[0.16]">Rate</span>
        </button>
      )}
    </div>
  );
}

// ── One course ───────────────────────────────────────────────────────────────

type ReviewSort = "new" | "high" | "low";

const REVIEW_SORTS: { value: ReviewSort; label: string }[] = [
  { value: "new", label: "Newest" },
  { value: "high", label: "Highest" },
  { value: "low", label: "Lowest" },
];

function CoursePage({ code }: { code: string }) {
  const navigate = useNavigate();
  const run = (useLocation().state as { run?: RatingRun } | null)?.run;
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(run != null);
  const [reviewSort, setReviewSort] = useState<ReviewSort>("new");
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

  const back = () => (window.history.length > 1 ? navigate(-1) : navigate("/courses", { replace: true }));
  const next = run?.codes[run.at + 1];
  /** On to the next course of the run. Each replaces the last, so back always returns to the list. */
  const goOn = () => (next ? navigate(`/courses/${encodeURIComponent(next)}`, { replace: true, state: { run: { ...run, at: run!.at + 1 } } }) : back());

  const writing = editing && course?.access === "OPEN";
  const others = course?.reviews.filter((r) => !r.isMine) ?? [];
  const written = others.filter(saysMore);
  // The server sends the newest first
  if (reviewSort !== "new") written.sort((a, b) => (reviewSort === "high" ? b.rating - a.rating : a.rating - b.rating));
  const ratingOnly = others.length - written.length;

  return (
    <div className="flex flex-1 flex-col gap-3.5 pb-8">
      <PageHeader
        title={course?.name ?? code}
        subtitle={[course && course.name !== course.code && course.code, writing && run && run.codes.length > 1 && `${run.at + 1} of ${run.codes.length}`].filter(Boolean).join(" · ") || undefined}
        onBack={writing && !run ? () => setEditing(false) : back}
      />
      {error && <EmptyNote>{error}</EmptyNote>}
      {!course && !error && <ListSkeleton />}
      {course && writing && (
        <ReviewForm
          course={course}
          submitLabel={course.myReview ? "Save changes" : next ? "Post and rate next" : "Post anonymously"}
          cancelLabel={next ? "Skip" : "Cancel"}
          onSaved={(c) => {
            toast.success(run && !next && run.codes.length > 1 ? "Posted. Thanks for helping juniors" : course.myReview ? "Your review is saved" : "Posted anonymously");
            if (run) return goOn();
            setCourse(c);
            setEditing(false);
          }}
          onCancel={() => {
            // Skipping keeps the draft for later
            if (run) return goOn();
            writeReviewDraft(code, null);
            setEditing(false);
          }}
        />
      )}
      {course && !writing && (
        <>
          {course.reviewCount > 0 && <ScoreCard course={course} />}

          {course.myReview ? (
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
              {written.length > 2 && <ChoiceChips label="Sort reviews" options={REVIEW_SORTS} value={reviewSort} onChange={setReviewSort} />}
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
              {ratingOnly === 1 ? "student" : "students"} only gave a rating.
            </p>
          )}
          {course.reviewCount === 0 && !course.myReview && (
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
    <section className={card}>
      <div className="flex items-center gap-5 px-4 py-4">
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
      </div>
      <CommonAnswers reviews={course.reviews} />
    </section>
  );
}

/** What most said about the teaching, grading and workload. */
function CommonAnswers({ reviews }: { reviews: CourseReview[] }) {
  const rows = QUICK_QUESTIONS.map(({ key, label, answers }) => {
    const counts = answers.map((_, i) => reviews.filter((r) => r[key] === i + 1).length);
    const top = Math.max(...counts);
    const total = counts.reduce((a, b) => a + b, 0);
    const most = answers.filter((_, i) => counts[i] === top);
    const mixed = most.length === answers.length;
    return { label, total, answer: mixed ? "Mixed" : most.join(" / "), note: mixed ? `${total} answers` : `${top} of ${total}` };
  });
  if (rows.every((r) => r.total === 0)) return null;
  return (
    <dl className="grid grid-cols-3 divide-x divide-white/[0.06] border-t border-white/[0.06] py-3">
      {rows.map((r) => (
        <div key={r.label} className="min-w-0 px-2 text-center">
          <dt className="text-[10.5px] text-white/45">{r.label}</dt>
          <dd className="mt-0.5 text-[13.5px] font-semibold leading-tight">{r.total ? r.answer : "–"}</dd>
          <dd className="mt-0.5 text-[10.5px] tabular-nums text-white/40">{r.total ? r.note : "No answers"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Anything beyond the bare rating. */
const saysMore = (r: CourseReview) => !!r.notes || QUICK_QUESTIONS.some(({ key }) => r[key]);

function ReviewCard({ review: r, children }: { review: CourseReview; children: React.ReactNode }) {
  return (
    <article className={cn(card, "px-3.5 pb-2 pt-3.5")}>
      <div className="flex items-start gap-3">
        <RatingBadge rating={r.rating} className="h-9 w-9 text-[14px]" />
        <div className="min-w-0 flex-1 space-y-2 pt-1.5">
          {(r.notes || !saysMore(r)) && (
            <p className={cn("whitespace-pre-wrap break-words text-[13.5px] leading-relaxed", r.notes ? "text-white/85" : "text-white/40")}>{r.notes ?? "Only a rating"}</p>
          )}
          {QUICK_QUESTIONS.some(({ key }) => r[key]) && (
            <p className="flex flex-wrap gap-1">
              {QUICK_QUESTIONS.map(({ key, label, answers }) =>
                r[key] ? (
                  <span key={key} className="rounded-full bg-white/[0.07] px-2 py-1 text-[10.5px] leading-none text-white/50">
                    {label} <span className="font-semibold text-white/85">{answers[r[key]! - 1]}</span>
                  </span>
                ) : null,
              )}
            </p>
          )}
        </div>
      </div>
      <div className="mt-1.5 flex items-center">
        <span className="flex-1 pl-12 text-[11.5px] text-white/40">{r.semester && `Took it in ${r.semester}`}</span>
        {children}
      </div>
    </article>
  );
}
