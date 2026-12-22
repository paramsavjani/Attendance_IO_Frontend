import { CSSProperties, HTMLAttributes, PointerEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Lens, lensAt } from "@/components/layout/Lens";
import { BAR_INSET, BarSize, Frame, TabBarMotion } from "@/lib/tabBarMotion";
import { cn } from "@/lib/utils";

const BAR_SHAPE = { bezel: 22, depth: 54 };
/** A water drop: clear and magnifying, the bend kept to the rim so the label inside stays readable. */
const DROP_SHAPE = { bezel: 12, depth: 7, zoom: 1.22 };
/** For small text: a softer rim, so letters are not torn at the edge. */
const CALM_SHAPE = { bezel: 12, depth: 3, zoom: 1.16 };
const LEVELS = 12;
const FRAME = 1000 / 60;

const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * A bar of glass tabs, after the iPhone's: press a tab and a drop of glass lifts off it, drag it along
 * the bar and the tabs magnify and bend inside it, let go and it lands on the nearest one.
 * GlassTabBar (bottom) and GlassSegmentedControl (top of a page) are both made of this.
 */
export function GlassTrack({
  count,
  selected,
  size,
  onSelect,
  children,
  className,
  ...rest
}: {
  count: number;
  /** -1 when no tab is chosen. */
  selected: number;
  size: BarSize;
  onSelect: (index: number) => void;
  /** The tabs. `lit` is the one to light up; `click` is for the keyboard and screen readers, as fingers and mice are handled here. */
  children: (lit: number, click: (index: number) => void) => ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "children" | "onSelect">) {
  const { pill: pillHeight, lift, calm } = size;
  const bar = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLSpanElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const gloss = useRef<HTMLSpanElement>(null);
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
    const dropped = place(m.tabWidth / 2 + lift, pillHeight / 2 + lift);
    if (calm) {
      return [
        [drop, { transform: dropped }],
        [
          drop,
          {
            backdropFilter: lensAt(drop.current, f.glass, LEVELS),
            // Undoes the squeeze of the scale above, so the ends stay round
            borderRadius: `${(f.halfHeight * (m.tabWidth / 2 + lift)) / f.halfWidth}px / 50%`,
          },
        ],
        [gloss, { opacity: f.glass }],
      ] as const;
    }
    return [
      [pill, { transform: place(m.tabWidth / 2, pillHeight / 2), opacity: f.fill }],
      [drop, { transform: dropped, opacity: f.glass }],
      // The bar's glass opens under the drop, so the page shows through it clear (the mask is in index.css)
      [
        glass,
        {
          maskSize: `${2 * f.halfWidth * f.glass}px ${2 * f.halfHeight * f.glass}px, 100% 100%`,
          maskPosition: `${f.x - f.halfWidth * f.glass}px ${BAR_INSET + pillHeight / 2 - f.halfHeight * f.glass}px, 0 0`,
        },
      ],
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
    const plays = frames[0].map(([el], i) =>
      el.current!.animate(
        frames.map((f) => ({ ...f[i][1] })),
        { duration: (frames.length - 1) * FRAME, easing: "linear" },
      ),
    );
    landing.current = { plays, states };
  };

  useLayoutEffect(() => {
    const el = bar.current!;
    const measure = () => {
      const now = motion.current;
      if (!el.offsetWidth || (now?.width === el.offsetWidth && now.count === count)) return;
      takeOver();
      pointer.current = null;
      setHeld(null);
      motion.current = new TabBarMotion(el.offsetWidth, count, now?.count === count ? now.chosen : selected, size);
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
  }, [count]);

  useEffect(() => {
    const m = motion.current;
    if (!m || pointer.current !== null || m.chosen === selected) return;
    takeOver();
    if (selected < 0 || m.chosen < 0) {
      // No pill to fly from, or none to fly to
      motion.current = new TabBarMotion(m.width, m.count, selected, size);
      draw();
    } else {
      m.go(selected);
      land();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const along = (e: PointerEvent) => e.clientX - bar.current!.getBoundingClientRect().left;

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
      {...rest}
      ref={bar}
      className={cn("tab-bar", className)}
      data-held={held !== null || undefined}
      data-none={(selected < 0 && held === null) || undefined}
      style={{ height: pillHeight + 2 * BAR_INSET, "--tab": `${tabWidth}px` } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => release(e, false)}
      onPointerCancel={(e) => release(e, true)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span ref={glass} aria-hidden className="nav-glass absolute inset-0 rounded-full" />
      {!calm && <span ref={pill} aria-hidden className="tab-pill" style={{ height: pillHeight, top: BAR_INSET }} />}
      {children(lit, (index) => performance.now() - lastTouch.current > 500 && onSelect(index))}
      <span
        ref={drop}
        aria-hidden
        className="tab-drop"
        style={{
          width: Math.round(tabWidth + 2 * lift),
          height: pillHeight + 2 * lift,
          top: BAR_INSET - lift,
        }}
      >
        {calm && <span ref={gloss} className="tab-gloss" />}
      </span>
      {/* After the elements they work on, so those are there to measure */}
      {calm ? (
        <Lens name="calm-lens" target={drop} shape={CALM_SHAPE} blur={0} fringe={0} levels={LEVELS} />
      ) : (
        <>
          <Lens name="bar-lens" target={glass} shape={BAR_SHAPE} blur={2.2} fringe={0.12} />
          <Lens name="drop-lens" target={drop} shape={DROP_SHAPE} blur={0} fringe={0.03} />
        </>
      )}
    </div>
  );
}
