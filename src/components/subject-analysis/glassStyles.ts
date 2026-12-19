import { cn } from "@/lib/utils";

/** Frosted pill used for filter chips, in the same glass language as the segmented control. */
export function glassChipClass(active: boolean): string {
  return cn(
    "px-3 py-1 rounded-full text-[11px] font-medium border glass-btn",
    active
      ? "is-on text-foreground"
      : "text-muted-foreground hover:text-foreground"
  );
}
