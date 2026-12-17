import { API_CONFIG, authenticatedFetch } from "@/lib/api";

/** Anonymous course reviews. The server never sends who wrote one. */

/** OPEN: can review · IN_PROGRESS: taking it now, classes not over · NOT_TAKEN: can only read */
export type CourseAccess = "OPEN" | "IN_PROGRESS" | "NOT_TAKEN";

export interface CourseSummary {
  code: string;
  name: string;
  averageRating: number | null;
  reviewCount: number;
  access: CourseAccess;
  myRating: number | null;
}

export interface CourseList {
  courses: CourseSummary[];
  totalReviews: number;
}

/** The questions answered with one tap. The answers are stored as 1, 2 and 3, in this order. */
export const QUICK_QUESTIONS = [
  { key: "teaching", label: "Teaching", answers: ["Weak", "Okay", "Great"] },
  { key: "grading", label: "Grading", answers: ["Strict", "Fair", "Lenient"] },
  { key: "workload", label: "Workload", answers: ["Light", "Medium", "Heavy"] },
] as const;

export type QuickAnswers = Partial<Record<(typeof QUICK_QUESTIONS)[number]["key"], number | null>>;

export interface CourseReview extends QuickAnswers {
  id: number;
  rating: number;
  notes: string | null;
  semester: string | null;
  isMine: boolean;
  /** Reported enough times to be hidden; only its writer still gets it */
  hidden: boolean;
  reportedByMe: boolean;
}

export interface CourseDetail {
  code: string;
  name: string;
  averageRating: number | null;
  reviewCount: number;
  /** Reviews per rating, 1/10 first */
  distribution: number[];
  access: CourseAccess;
  myReview: CourseReview | null;
  reviews: CourseReview[];
}

export const MAX_NOTES = 2000;

/** The course a subject code belongs to: IT304-A and IT304-B are both IT304. Mirrors the server's CourseCode. */
export function courseCodeOf(subjectCode: string): string {
  const code = subjectCode.toUpperCase().replace(/\s+/g, "");
  return code.replace(/^([A-Z]{2}\d{3,4})-[A-Z]$/, "$1");
}

/** Calls the API; throws with the server's message, which is written to be shown as is. */
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const fallback = "Couldn't reach the server. Check your connection and try again.";
  const res = await authenticatedFetch(`${API_CONFIG.BASE_URL}/api/courses${path}`, options).catch(() => {
    throw new Error(fallback);
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || data?.error || fallback);
  return data;
}

export const fetchCourses = () => request<CourseList>("");

export const fetchCourse = (code: string) => request<CourseDetail>(`/${encodeURIComponent(code)}`);

export const saveCourseReview = (code: string, review: { rating: number; notes: string } & QuickAnswers) =>
  request<CourseDetail>(`/${encodeURIComponent(code)}/review`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(review),
  });

export const deleteCourseReview = (code: string) => request<CourseDetail>(`/${encodeURIComponent(code)}/review`, { method: "DELETE" });

export const reportCourseReview = (id: number) => request<CourseDetail>(`/reviews/${id}/report`, { method: "POST" });
