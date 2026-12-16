import type { LucideIcon } from "lucide-react";
import { GlassTrack } from "@/components/layout/GlassTrack";
import { BAR_INSET, LENS_LIFT, PILL_HEIGHT } from "@/lib/tabBarMotion";

export type Tab = { icon: LucideIcon; label: string; path: string };

export const TAB_BAR_HEIGHT = PILL_HEIGHT + 2 * BAR_INSET;

const SIZE = { pill: PILL_HEIGHT, lift: LENS_LIFT };

/** The bottom bar. `selected` is -1 on pages that belong to no tab. */
export function GlassTabBar({
  tabs,
  selected,
  badge,
  onSelect,
}: {
  tabs: Tab[];
  selected: number;
  /** Path of a tab with something unread. */
  badge?: string;
  onSelect: (index: number) => void;
}) {
  return (
    <GlassTrack count={tabs.length} selected={selected} size={SIZE} refracts onSelect={onSelect}>
      {(lit, click) =>
        tabs.map((tab, index) => (
          <button
            key={tab.path}
            type="button"
            data-nav-index={index}
            data-lit={lit === index || undefined}
            aria-current={selected === index ? "page" : undefined}
            onClick={() => click(index)}
            className="tab-item"
          >
            <span className="relative">
              <tab.icon className="h-[23px] w-[23px]" strokeWidth={lit === index ? 2.4 : 1.8} />
              {badge === tab.path && (
                <span
                  aria-hidden
                  className="absolute -right-1.5 -top-0.5 h-[7px] w-[7px] rounded-full bg-rose-500 ring-2 ring-background"
                />
              )}
            </span>
            <span className="text-[10px] font-semibold leading-none">{tab.label}</span>
          </button>
        ))
      }
    </GlassTrack>
  );
}
