import { PointerEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { EyeOff, Loader2 } from "lucide-react";
import { card } from "@/components/placements/PlacementPieces";
import { ratingTone } from "@/components/courses/CoursePieces";
import { MAX_NOTES, QUICK_QUESTIONS, saveCourseReview, type CourseDetail, type QuickAnswers } from "@/lib/courses";
import { readReviewDraft, writeReviewDraft } from "@/lib/reviewDrafts";
import { cn } from "@/lib/utils";

const RATING_WORDS = ["Avoid it", "Very poor", "Poor", "Below average", "Average", "Decent", "Good", "Very good", "Excellent", "Must take"];
const NOTE_STARTERS = ["Exams", "Projects", "Labs", "Tips"];

/** Write or edit a review: a rating, three one-tap answers, and notes. Only the rating is needed. */
export function ReviewForm({
  course,
  submitLabel,
  cancelLabel = "Cancel",
  onSaved,
  onCancel,
}: {
  course: CourseDetail;
  submitLabel: string;
  cancelLabel?: string;
  onSaved: (course: CourseDetail) => void;
  onCancel: () => void;
}) {
  const before = course.myReview;
  const [draft] = useState(() => readReviewDraft(course.code));
  const [rating, setRating] = useState<number | null>(draft?.rating ?? before?.rating ?? null);
  const [answers, setAnswers] = useState<QuickAnswers>(
    draft?.answers ?? { teaching: before?.teaching, grading: before?.grading, workload: before?.workload },
  );
  const [notes, setNotes] = useState(draft?.notes ?? before?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const notesBox = useRef<HTMLTextAreaElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    if (touched.current) writeReviewDraft(course.code, { rating, answers, notes });
  }, [course.code, rating, answers, notes]);

  const change = (apply: () => void) => {
    touched.current = true;
    setError(null);
    apply();
  };

  const start = (word: string) => {
    const text = notes.trimEnd();
    // Drawn at once, so the cursor lands after the text while the tap may still open the keyboard
    flushSync(() => change(() => setNotes(`${text}${text && "\n"}${word}: `.slice(0, MAX_NOTES))));
    const box = notesBox.current;
    box?.focus();
    box?.setSelectionRange(box.value.length, box.value.length);
  };

  const save = async () => {
    if (rating == null) {
      setError("Pick a rating from 1 to 10.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveCourseReview(course.code, { rating, notes, ...answers });
      writeReviewDraft(course.code, null);
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <section className={cn(card, "p-4")}>
        <RatingPicker value={rating} onChange={(n) => change(() => setRating(n))} />
      </section>

      <section className={cn(card, "divide-y divide-white/[0.06] px-4")}>
        {QUICK_QUESTIONS.map(({ key, label, answers: choices }) => (
          <div key={key} role="group" aria-label={label} className="flex items-center gap-3 py-3">
            <span className="w-[68px] shrink-0 text-[13px] font-medium text-white/70">{label}</span>
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
              {choices.map((choice, i) => {
                const on = answers[key] === i + 1;
                return (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={on}
                    onClick={() => change(() => setAnswers((now) => ({ ...now, [key]: on ? null : i + 1 })))}
                    className={cn(
                      "h-10 rounded-full text-[12.5px] font-semibold transition-colors",
                      on ? "bg-white text-black" : "bg-white/[0.06] text-white/65 active:bg-white/[0.12]",
                    )}
                  >
                    {choice}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section className={cn(card, "p-4")}>
        <div className="flex items-baseline justify-between">
          <label htmlFor="course-notes" className="text-[13.5px] font-semibold">
            What should juniors know?
          </label>
          {notes.length > MAX_NOTES - 200 && <span className="text-[11px] tabular-nums text-white/45">{MAX_NOTES - notes.length} left</span>}
        </div>
        <textarea
          ref={notesBox}
          id="course-notes"
          value={notes}
          maxLength={MAX_NOTES}
          onChange={(e) => change(() => setNotes(e.target.value))}
          placeholder="Even one line helps. What do you wish you knew before taking it?"
          rows={3}
          className="mt-2.5 w-full resize-y rounded-xl border border-white/[0.08] bg-black/25 px-3.5 py-3 text-[14px] leading-relaxed text-white outline-none placeholder:text-white/35 focus:border-white/25"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {NOTE_STARTERS.map((word) => (
            <button
              key={word}
              type="button"
              aria-label={`Add a line about ${word.toLowerCase()}`}
              onClick={() => start(word)}
              className="h-8 rounded-full border border-white/[0.1] px-3 text-[12px] font-medium text-white/65 active:bg-white/[0.08]"
            >
              + {word}
            </button>
          ))}
        </div>
      </section>

      <p className="flex gap-2 px-1 text-[12px] leading-snug text-white/50">
        <EyeOff className="mt-px h-3.5 w-3.5 shrink-0" />
        Your name is never shown, only your answers and the semester you took it. Avoid details that give you away.
      </p>
      {error && (
        <p role="alert" className="px-1 text-[12.5px] text-rose-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="h-12 flex-1 rounded-2xl border border-white/[0.08] bg-white/[0.035] text-[14px] font-medium active:bg-white/[0.08]"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex h-12 flex-[2] items-center justify-center gap-2 rounded-2xl bg-white text-[14px] font-semibold text-black active:scale-[0.99]"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </div>
  );
}

/** 1 to 10, by tapping a number or sliding along them. */
function RatingPicker({ value, onChange }: { value: number | null; onChange: (rating: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null);
  /** The finger on the row, and the rating to go back to if it turns out to be scrolling. */
  const held = useRef<{ pointer: number; before: number | null } | null>(null);

  const pick = (e: PointerEvent) => {
    const { left, width } = row.current!.getBoundingClientRect();
    const n = Math.min(10, Math.max(1, Math.ceil(((e.clientX - left) / width) * 10)));
    if (n !== value) onChange(n);
  };
  const letGo = (e: PointerEvent) => {
    if (e.pointerId === held.current?.pointer) held.current = null;
  };

  return (
    <>
      <div className="flex h-9 items-baseline justify-between">
        <span className="text-[13.5px] font-semibold">{value == null ? "How was it?" : RATING_WORDS[value - 1]}</span>
        <span className={cn("text-[30px] font-bold leading-none tabular-nums", value == null && "text-white/25")}>
          {value ?? "–"}
          <span className="ml-0.5 text-[13px] font-semibold text-white/40">/10</span>
        </span>
      </div>
      <div
        ref={row}
        role="group"
        aria-label="Your rating out of 10"
        className="mt-3 grid touch-pan-y select-none grid-cols-10 gap-1"
        onPointerDown={(e) => {
          if (held.current || e.button !== 0) return;
          held.current = { pointer: e.pointerId, before: value };
          row.current!.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => e.pointerId === held.current?.pointer && pick(e)}
        onPointerUp={letGo}
        onPointerCancel={(e) => {
          if (e.pointerId === held.current?.pointer) onChange(held.current.before);
          letGo(e);
        }}
      >
        {RATING_WORDS.map((word, i) => (
          <button
            key={word}
            type="button"
            aria-pressed={value === i + 1}
            aria-label={`${i + 1} out of 10, ${word}`}
            onClick={() => onChange(i + 1)}
            className={cn(
              "h-12 rounded-lg text-[14px] font-semibold tabular-nums transition-colors",
              value != null && i < value ? ratingTone(value) : "bg-white/[0.06] text-white/55",
              value === i + 1 && "ring-1 ring-inset ring-current",
            )}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </>
  );
}
