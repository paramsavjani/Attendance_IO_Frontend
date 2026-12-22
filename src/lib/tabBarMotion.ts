/**
 * How the glass tab bars move: touches and time go in, what to draw comes out.
 * The springs and sizes are Apple's own tab bar as measured by Dimitry Kozlov in
 * https://github.com/Dm-code-prog/liquid-glass (MIT, Copyright (c) 2026 Dimitry Kozlov),
 * cut down here to tabs of one width.
 */
type Spring = { response: number; damping: number };
type Moving = { value: number; velocity: number };

export const BAR_INSET = 4;
export const PILL_HEIGHT = 54;
/** Lifted, the lens grows this much past the pill on every side. */
export const LENS_LIFT = 8;
const OVERRUN = 6;
const CAUGHT = 7.25;

const SPRINGS = {
  lift: { response: 0.243, damping: 1 },
  sink: { response: 0.25, damping: 1 },
  fill: { response: 0.1, damping: 1 },
  refill: { response: 0.08, damping: 1 },
  follow: { response: 0.1, damping: 0.85 },
  travel: { response: 0.343, damping: 0.96 },
  jelly: { response: 1.09, damping: 0.377 },
  wobble: { response: 0.48, damping: 0.165 },
  settle: { response: 0.43, damping: 0.22 },
  settleCalm: { response: 0.25, damping: 1 },
} satisfies Record<string, Spring>;

/** One exact step of a damped spring, so the motion is the same at any frame rate. */
function step(s: Moving, target: number, { response, damping }: Spring, dt: number) {
  const omega = (2 * Math.PI) / response;
  const x = s.value - target;
  if (damping < 1) {
    const damped = omega * Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-damping * omega * dt);
    const cos = Math.cos(damped * dt);
    const sin = Math.sin(damped * dt);
    const b = (s.velocity + damping * omega * x) / damped;
    s.value = target + decay * (x * cos + b * sin);
    s.velocity = decay * ((b * damped - damping * omega * x) * cos - (x * damped + damping * omega * b) * sin);
  } else {
    const decay = Math.exp(-omega * dt);
    const b = s.velocity + omega * x;
    s.value = target + decay * (x + b * dt);
    s.velocity = decay * (b - omega * (x + b * dt));
  }
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const at = (value: number): Moving => ({ value, velocity: 0 });

/**
 * The bar's resting pill height, and how far its lens grows past the pill. A `calm` bar is for small
 * text: its pill turns into the lens instead of swapping with it, and lands without a wobble.
 */
export type BarSize = { pill: number; lift: number; calm?: boolean };

export type Frame = {
  /** Middle of the lens along the bar, and its size next to the resting pill's. */
  x: number;
  halfWidth: number;
  halfHeight: number;
  /** 0 a flat pill, 1 a lens of glass. */
  glass: number;
  fill: number;
};

export class TabBarMotion {
  readonly tabWidth: number;
  private s;

  constructor(
    readonly width: number,
    readonly count: number,
    chosen: number,
    readonly size: BarSize = { pill: PILL_HEIGHT, lift: LENS_LIFT },
  ) {
    this.tabWidth = (width - 2 * BAR_INSET) / count;
    const x = this.middle(Math.max(0, chosen));
    this.s = {
      chosen,
      held: false,
      /** The selection is a lens until `until`, when it goes flat again. */
      glass: false,
      /** The lens is flying to a tab, not kept to the finger. */
      flying: false,
      clock: 0,
      began: 0,
      until: 0,
      grab: 0,
      from: x,
      finger: x,
      target: x,
      x: at(x),
      lift: at(0),
      optic: at(0),
      fill: at(1),
      jelly: at(0),
    };
  }

  get chosen() {
    return this.s.chosen;
  }
  /** The tab under the finger. */
  get over() {
    return this.under(this.s.finger);
  }

  middle(index: number) {
    return BAR_INSET + this.tabWidth * (index + 0.5);
  }
  private under(x: number) {
    return clamp(Math.floor((x - BAR_INSET) / this.tabWidth), 0, this.count - 1);
  }
  /** Past the end tabs the lens gives a little, less and less. */
  private reach(x: number) {
    const low = this.middle(0);
    const high = this.middle(this.count - 1);
    const past = x - clamp(x, low, high);
    return clamp(x, low, high) + OVERRUN * (1 - Math.exp(-Math.abs(past) / 40)) * Math.sign(past);
  }

  down(x: number) {
    const s = this.s;
    s.finger = clamp(x, 0, this.width);
    // On a page that belongs to no tab there is no pill yet: it starts under the finger
    if (s.chosen < 0) s.x = at(this.middle(this.over));
    const onLens = Math.abs(x - s.x.value) <= this.tabWidth / 2;
    s.held = s.glass = true;
    s.flying = !onLens;
    s.began = s.clock;
    s.from = s.x.value;
    s.grab = (onLens ? s.x.value : this.middle(this.over)) - x;
    s.target = this.reach(x + s.grab);
  }

  move(x: number) {
    if (!this.s.held) return;
    this.s.finger = clamp(x, 0, this.width);
    this.s.target = this.reach(x + this.s.grab);
  }

  /** Lets go and returns the tab the lens goes to. A touch taken away goes back to its own tab. */
  up(cancelled = false) {
    if (!cancelled) this.s.chosen = this.over;
    this.s.held = false;
    this.fly(this.s.chosen);
    return this.s.chosen;
  }

  /** A tab chosen from elsewhere: a link, the back button, the keyboard. */
  go(index: number) {
    const s = this.s;
    s.chosen = index;
    s.glass = true;
    s.began = s.clock;
    s.from = s.x.value;
    this.fly(index);
  }

  private fly(index: number) {
    const s = this.s;
    s.target = this.middle(Math.max(0, index));
    s.flying = true;
    const tabs = Math.abs(s.target - s.from) / this.tabWidth;
    s.until = Math.max(s.clock + 0.008, s.began + 0.207 + 0.0132 * tabs);
  }

  advance(seconds: number) {
    const s = this.s;
    const settle = this.size.calm ? SPRINGS.settleCalm : SPRINGS.settle;
    // A late frame is not one long step, or the jelly would be pulled too hard
    let left = Math.min(seconds, 0.1);
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120);
      left -= h;
      s.clock += h;
      const speed = s.x.velocity;
      step(s.x, s.target, s.held && !s.flying ? SPRINGS.follow : SPRINGS.travel, h);
      if (s.held && s.flying && Math.abs(s.x.value - s.target) < CAUGHT) s.flying = false;
      if (!s.held && s.glass && s.clock >= s.until) s.glass = false;
      // The lens is soft: changing speed stretches it along the bar and thins it across
      const pull = (Math.abs(s.x.velocity) - Math.abs(speed)) / h;
      const stretch = s.flying ? clamp(pull * 1.16e-5, -0.33, 0.33) : clamp(pull * 3.5e-5, -3, 3);
      step(s.jelly, s.glass ? stretch : 0, !s.glass ? settle : s.flying ? SPRINGS.wobble : SPRINGS.jelly, h);
      step(s.lift, s.glass ? 1 : 0, s.glass ? SPRINGS.lift : SPRINGS.sink, h);
      step(s.optic, s.glass ? 1 : 0, s.glass ? SPRINGS.fill : SPRINGS.sink, h);
      step(s.fill, s.glass ? 0 : 1, s.glass ? SPRINGS.fill : SPRINGS.refill, h);
    }
  }

  get still() {
    const s = this.s;
    const rests = (m: Moving, to: number, within: number) =>
      Math.abs(m.value - to) < within && Math.abs(m.velocity) < within * 20;
    return (
      !s.held &&
      !s.glass &&
      rests(s.x, s.target, 0.1) &&
      rests(s.jelly, 0, 0.003) &&
      rests(s.lift, 0, 0.01) &&
      rests(s.optic, 0, 0.005)
    );
  }

  frame(): Frame {
    const s = this.s;
    const { pill, lift } = this.size;
    const up = clamp(s.lift.value, 0, 1.2);
    const stretch = clamp(s.jelly.value, -0.3, 0.3);
    return {
      x: s.x.value,
      halfWidth: (this.tabWidth / 2 + lift * up) * (1 + stretch),
      halfHeight: (pill / 2 + lift * up) * (1 - 0.5 * stretch),
      glass: clamp(s.optic.value, 0, 1),
      fill: clamp(s.fill.value, 0, 1),
    };
  }

  save() {
    return structuredClone(this.s);
  }
  restore(saved: ReturnType<TabBarMotion["save"]>) {
    this.s = structuredClone(saved);
  }
}
