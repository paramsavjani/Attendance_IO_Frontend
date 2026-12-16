import { useId } from "react";
import { cn } from "@/lib/utils";

/** The course reviews icon, a sibling of PlacementsIcon and ExperiencesIcon: an open book with a star above it. */
export function CourseReviewsIcon({ className }: { className?: string }) {
  const gradientId = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8 flex-shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F59E0B" />
          <stop offset="0.55" stopColor="#F97316" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gradientId})`} />
      <path d="M16 4.8l1.5 3.1 3.4.5-2.5 2.4.6 3.4-3-1.6-3 1.6.6-3.4-2.5-2.4 3.4-.5z" fill="#fff" />
      <path d="M15.3 17.9c-2.4-1.6-5.3-2-8.3-1.8v8.6c3-.2 5.9.2 8.3 1.8z" fill="#fff" />
      <path d="M16.7 17.9c2.4-1.6 5.3-2 8.3-1.8v8.6c-3-.2-5.9.2-8.3 1.8z" fill="#fff" fillOpacity="0.6" />
    </svg>
  );
}
