import type { QuickAnswers } from "@/lib/courses";

/** A course review being written, kept on the phone until it is posted or cancelled. */
export type ReviewDraft = { rating: number | null; notes: string; answers: QuickAnswers };

const PREFIX = "course-review-draft:";

export function readReviewDraft(code: string): ReviewDraft | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + code) ?? "null");
  } catch {
    return null;
  }
}

export function writeReviewDraft(code: string, draft: ReviewDraft | null) {
  try {
    if (draft) localStorage.setItem(PREFIX + code, JSON.stringify(draft));
    else localStorage.removeItem(PREFIX + code);
  } catch {
    // Storage is full or blocked: the draft just isn't kept
  }
}

/** On signing out: a draft is the writer's own. */
export function clearReviewDrafts() {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key));
}
