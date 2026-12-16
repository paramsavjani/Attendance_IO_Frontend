/**
 * The bend map for a pill of real glass: for every pixel, how far the light from behind it is shifted.
 * The rim is a rounded edge whose slope refracts by Snell's law; the flat middle bends nothing.
 * Red and green hold the x and y shift (128 = none), which is what feDisplacementMap reads.
 */
const GLASS = 1 / 1.5; // air to glass
/** The slope is infinite at the very rim, so the bend is capped here to keep the edge readable. */
const MAX_TILT = 1.35;

/** Width of the curved rim in px, and how thick the glass is: thicker bends further. */
const BEZEL = 20;
const DEPTH = 46;

/** Furthest shift in px; the filter's scale is twice this. */
export const LENS_REACH = DEPTH * Math.tan(MAX_TILT - Math.asin(GLASS * Math.sin(MAX_TILT)));

function shiftAt(inward: number) {
  if (inward >= BEZEL) return 0;
  const u = 1 - Math.max(0, inward) / BEZEL;
  // Slope of the squircle profile (1 - u^4)^(1/4): flat for longer than a circle, then rolls off fast
  const slope = u ** 3 / Math.max(1e-4, (1 - u ** 4) ** 0.75);
  const tilt = Math.min(MAX_TILT, Math.atan(slope));
  return DEPTH * Math.tan(tilt - Math.asin(GLASS * Math.sin(tilt)));
}

/** The map for a pill of this size as a PNG data URL, or null where there is no canvas. */
export function pillLensMap(width: number, height: number): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const image = ctx.createImageData(width, height);
  const r = height / 2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // Nearest point on the pill's centre line; the rim's outward direction points away from it
      const dx = px - Math.min(Math.max(px, r), width - r);
      const dy = py - r;
      const dist = Math.hypot(dx, dy) || 1;
      const shift = shiftAt(r - dist) / LENS_REACH;
      const i = (y * width + x) * 4;
      // A raised rim shows what lies further in, so the sample moves towards the centre line
      image.data[i] = 128 - (dx / dist) * shift * 127;
      image.data[i + 1] = 128 - (dy / dist) * shift * 127;
      image.data[i + 2] = 128;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/**
 * Only Chromium (the Android app, Chrome, Edge) can run an SVG filter on the page behind an element.
 * Safari and Firefox accept the CSS but draw nothing, so this has to go by browser. Phones with
 * little memory keep the plain frosted bar.
 */
export function canRefract(): boolean {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (
    /Chrome\/\d/.test(navigator.userAgent) &&
    (memory === undefined || memory >= 4) &&
    !window.matchMedia("(prefers-reduced-transparency: reduce)").matches
  );
}
