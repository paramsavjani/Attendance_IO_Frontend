import { RefObject, useLayoutEffect, useState } from "react";
import { LensShape, canRefract, pillLensMap } from "@/lib/lens";

/** Keep one colour channel, so each can be bent by a slightly different amount. */
const ONLY = {
  r: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0",
  g: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0",
  b: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0",
};

/**
 * Turns the pill it is given into a lens: what is behind bends at the rim, with the faint colour
 * fringe real glass has. Where the browser can't do it, nothing is added. Render it after its target,
 * and keep `shape` a constant: the map is only cut again when the target changes size.
 */
export function Lens({
  name,
  target,
  shape,
  blur,
  fringe,
}: {
  name: string;
  target: RefObject<HTMLElement>;
  shape: LensShape;
  blur: number;
  /** How much less blue is bent than red, 0 to 1. */
  fringe: number;
}) {
  const [lens, setLens] = useState<{ id: string; url: string; reach: number; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = target.current;
    if (!el || !canRefract()) return;
    const measure = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w || !h) return;
      // The size is in the id because Chromium keeps drawing the old map if it changes in place
      const id = `${name}-${w}x${h}`;
      setLens((now) => {
        if (now?.id === id) return now;
        const map = pillLensMap(w, h, shape);
        return map ? { id, ...map, w, h } : null;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, name, shape]);

  useLayoutEffect(() => {
    const el = target.current;
    if (!el || !lens) return;
    el.style.setProperty("--lens", `url(#${lens.id})`);
    el.classList.add("is-lens");
    return () => el.classList.remove("is-lens");
  }, [target, lens]);

  if (!lens) return null;
  const bend = (channel: keyof typeof ONLY, strength: number) => (
    <>
      <feDisplacementMap
        in="soft"
        in2="map"
        scale={(2 * lens.reach * 128 * strength) / 127}
        xChannelSelector="R"
        yChannelSelector="G"
        result={`bent-${channel}`}
      />
      <feColorMatrix in={`bent-${channel}`} type="matrix" values={ONLY[channel]} result={channel} />
    </>
  );

  return (
    <svg aria-hidden width="0" height="0" className="pointer-events-none absolute">
      <filter
        id={lens.id}
        x="0"
        y="0"
        width={lens.w}
        height={lens.h}
        filterUnits="userSpaceOnUse"
        primitiveUnits="userSpaceOnUse"
        colorInterpolationFilters="sRGB"
      >
        <feImage href={lens.url} x="0" y="0" width={lens.w} height={lens.h} preserveAspectRatio="none" result="map" />
        <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="soft" />
        {bend("r", 1)}
        {bend("g", 1 - fringe / 2)}
        {bend("b", 1 - fringe)}
        <feBlend in="r" in2="g" mode="screen" result="rg" />
        <feBlend in="rg" in2="b" mode="screen" />
      </filter>
    </svg>
  );
}
