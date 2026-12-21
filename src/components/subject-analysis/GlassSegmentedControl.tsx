import type { KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { GlassTrack } from "@/components/layout/GlassTrack";
import { UpdatesBadge } from "@/components/placements/UpdatesBadge";
import { cn } from "@/lib/utils";

export interface GlassSegment<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  /** A small number after the label. */
  count?: number;
  /** New things on this tab: a red number on its top right corner. */
  updates?: number;
}

interface Props<T extends string> {
  segments: GlassSegment<T>[];
  value: T;
  onChange: (value: NoInfer<T>) => void;
  /** What the tabs choose between, for screen readers. */
  label: string;
  className?: string;
}

const SIZE = { pill: 36, lift: 8, calm: true };

/** The tabs at the top of a page: the bottom bar's glass, in one line. */
export function GlassSegmentedControl<T extends string>({ segments, value, onChange, label, className }: Props<T>) {
  const selected = segments.findIndex((s) => s.value === value);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = segments[selected + by];
    if (!by || !next) return;
    e.preventDefault();
    onChange(next.value);
    e.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[selected + by]?.focus();
  };

  return (
    <GlassTrack
      count={segments.length}
      selected={selected}
      size={SIZE}
      onSelect={(index) => onChange(segments[index].value)}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn("is-segments", className)}
    >
      {(lit, click) =>
        segments.map(({ value: id, label: name, icon: Icon, count, updates = 0 }, index) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected === index}
            data-lit={lit === index || undefined}
            onClick={() => click(index)}
            className="tab-item"
          >
            <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-bold">
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
              {name}
              {count != null && <span className="font-medium tabular-nums opacity-80">{count}</span>}
            </span>
            <UpdatesBadge count={updates} className="absolute -top-2 right-0.5 h-5 min-w-5 text-[11px] ring-[2.5px] ring-background" />
          </button>
        ))
      }
    </GlassTrack>
  );
}
