import { useId } from "react";
import { cn } from "@/lib/utils";

/** The class-polls app icon: a green tile holding a chat bubble with three result bars. */
export function PollsIcon({ className }: { className?: string }) {
  const gradientId = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8 flex-shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${gradientId})`} />
      {/* Chat bubble */}
      <path
        d="M8 6.5h16a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-8l-5 4.2v-4.2H8a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3z"
        fill="#fff"
      />
      {/* Result bars, the winner in full colour */}
      <rect x="10" y="13.5" width="3" height="5" rx="1" fill="#0D9488" fillOpacity="0.45" />
      <rect x="14.5" y="10" width="3" height="8.5" rx="1" fill="#0D9488" />
      <rect x="19" y="15" width="3" height="3.5" rx="1" fill="#0D9488" fillOpacity="0.45" />
    </svg>
  );
}
