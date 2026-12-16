import { CSSProperties, PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Lens } from "@/components/layout/Lens";
import { BAR_INSET, Frame, LENS_LIFT, PILL_HEIGHT, TabBarMotion } from "@/lib/tabBarMotion";

export type Tab = { icon: LucideIcon; label: string; path: string };

export const TAB_BAR_HEIGHT = PILL_HEIGHT + 2 * BAR_INSET;

const BAR_SHAPE = { bezel: 20, depth: 46 };
const DROP_SHAPE = { bezel: 20, depth: 13, zoom: 1.16 };
const FRAME = 1000 / 60;

const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The bottom bar, after the iPhone's: press a tab and a drop of glass lifts off it, drag it along the
 * bar and the tabs magnify and bend inside it, let go and it lands on the nearest one.
 * `selected` is -1 on pages that belong to no tab.
 */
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
  const bar = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const motion = useRef<TabBarMotion | null>(null);
  const pointer = useRef<number | null>(null);
  const loop = useRef(0);
  /** The landing in progress: its animations, and the motion at each of its frames. */
  const landing = useRef<{ plays: Animation[]; states: ReturnType<TabBarMotion["save"]>[] } | null>(null);
  const lastTouch = useRef(0);
  /** The tab lit up while a finger is on the bar. */
  const [held, setHeld] = useState<number | null>(null);
  const [tabWidth, setTabWidth] = useState(0);

  const looks = (f: Frame) => {
    const m = motion.current!;
    const place = (halfWidth: number, halfHeight: number) =>
      `translateX(${f.x - halfWidth}px) scale(${f.halfWidth / halfWidth}, ${f.halfHeight / halfHeight})`;
    return [
      [bar, { transform: `scale(${f.barScale})` }],
      [pill, { transform: place(m.tabWidth / 2, PILL_HEIGHT / 2), opacity: f.fill }],
      [drop, { transform: place(m.tabWidth / 2 + LENS_LIFT, PILL_HEIGHT / 2 + LENS_LIFT), opacity: f.glass }],
    ] as const;
  };

  const draw = () => {
    for (const [el, look] of looks(motion.current!.frame())) {
      if (el.current) Object.assign(el.current.style, look);
    }
  };

  /** Takes over from a landing that is still playing, from the very frame it is on. */
  const takeOver = () => {
    cancelAnimationFrame(loop.current);
    const now = landing.current;
    landing.current = null;
    if (!now) return;
    const time = Number(now.plays[0]?.currentTime ?? 0);
    const state = now.plays[0]?.playState === "finished" ? undefined : now.states[Math.floor(time / FRAME)];
    if (state) {
      const { chosen } = motion.current!;
      motion.current!.restore({ ...state, chosen });
    }
    now.plays.forEach((play) => play.cancel());
  };

  /**
   * Works the whole landing out at once and hands it to the compositor, so it stays smooth while
   * the page being opened is busy rendering.
   */
  const land = () => {
    cancelAnimationFrame(loop.current);
    const m = motion.current!;
    const states = [];
    const frames = [];
    while (!m.still && frames.length < 180) {
      states.push(m.save());
      frames.push(looks(m.frame()));
      m.advance(FRAME / 1000);
    }
    draw();
    if (frames.length < 2 || lessMotion()) return;
    frames.push(looks(m.frame()));
    const plays = [bar, pill, drop].map((el, i) =>
      el.current!.animate(
        frames.map((f) => f[i][1]),
        { duration: (frames.length - 1) * FRAME, easing: "linear" },
      ),
    );
    landing.current = { plays, states };
  };

  useLayoutEffect(() => {
    const el = bar.current!;
    const measure = () => {
      if (!el.offsetWidth || motion.current?.width === el.offsetWidth) return;
      takeOver();
      pointer.current = null;
      setHeld(null);
      motion.current = new TabBarMotion(el.offsetWidth, tabs.length, motion.current?.chosen ?? selected);
      setTabWidth(motion.current.tabWidth);
      draw();
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(loop.current);
    };
    // Only the bar's own size matters here; the selected tab is followed below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.length]);

  useEffect(() => {
    const m = motion.current;
    if (!m || pointer.current !== null || m.chosen === selected) return;
    takeOver();
    if (selected < 0 || m.chosen < 0) {
      // No pill to fly from, or none to fly to
      motion.current = new TabBarMotion(m.width, m.count, selected);
      draw();
    } else {
      m.go(selected);
      land();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  /** Where a touch is along the bar at rest: the bar swells about its middle. */
  const along = (e: PointerEvent) => {
    const box = bar.current!.getBoundingClientRect();
    return e.clientX - (box.left + box.width / 2 - motion.current!.width / 2);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (pointer.current !== null || e.button !== 0 || !motion.current) return;
    pointer.current = e.pointerId;
    bar.current!.setPointerCapture(e.pointerId);
    takeOver();
    motion.current.down(along(e));
    setHeld(motion.current.over);
    let last = performance.now();
    const tick = (now: number) => {
      motion.current!.advance(Math.max(0, now - last) / 1000);
      last = now;
      draw();
      loop.current = requestAnimationFrame(tick);
    };
    loop.current = requestAnimationFrame(tick);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerId !== pointer.current) return;
    const before = motion.current!.over;
    motion.current!.move(along(e));
    const { over } = motion.current!;
    if (over === before) return;
    setHeld(over);
    try {
      navigator.vibrate?.(6);
    } catch {
      // Some browsers refuse; the tick is only a nicety
    }
  };

  const release = (e: PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== pointer.current) return;
    pointer.current = null;
    lastTouch.current = performance.now();
    const index = motion.current!.up(cancelled);
    land();
    setHeld(null);
    if (!cancelled) onSelect(index);
  };

  const lit = held ?? selected;

  return (
    <div
      ref={bar}
      className="tab-bar"
      data-held={held !== null || undefined}
      data-none={(selected < 0 && held === null) || undefined}
      style={{ height: TAB_BAR_HEIGHT, "--tab": `${tabWidth}px` } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => release(e, false)}
      onPointerCancel={(e) => release(e, true)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span ref={glass} aria-hidden className="nav-glass absolute inset-0 rounded-full" />
      <span ref={pill} aria-hidden className="tab-pill" style={{ height: PILL_HEIGHT, top: BAR_INSET }} />
      {tabs.map((tab, index) => (
        <button
          key={tab.path}
          type="button"
          data-nav-index={index}
          data-lit={lit === index || undefined}
          aria-current={selected === index ? "page" : undefined}
          // Fingers and mice are handled on the bar; this is for the keyboard and screen readers
          onClick={() => performance.now() - lastTouch.current > 500 && onSelect(index)}
          className="tab-item"
        >
          <span className="relative">
            <tab.icon className="h-[21px] w-[21px]" strokeWidth={lit === index ? 2.3 : 1.9} />
            {badge === tab.path && (
              <span
                aria-hidden
                className="absolute -right-1.5 -top-0.5 h-[7px] w-[7px] rounded-full bg-rose-500 ring-2 ring-background"
              />
            )}
          </span>
          <span className="text-[10px] font-semibold leading-none">{tab.label}</span>
        </button>
      ))}
      <span
        ref={drop}
        aria-hidden
        className="tab-drop"
        style={{
          width: Math.round(tabWidth + 2 * LENS_LIFT),
          height: PILL_HEIGHT + 2 * LENS_LIFT,
          top: BAR_INSET - LENS_LIFT,
        }}
      />
      {/* After the elements they work on, so those are there to measure */}
      <Lens name="bar-lens" target={glass} shape={BAR_SHAPE} blur={2.6} fringe={0.1} />
      <Lens name="drop-lens" target={drop} shape={DROP_SHAPE} blur={0.45} fringe={0.07} />
    </div>
  );
}
