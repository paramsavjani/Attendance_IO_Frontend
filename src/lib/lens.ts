/**
 * The bend map for a pill of real glass: for every pixel, how far the light from behind it is shifted.
 * The rim is a rounded edge whose slope refracts by Snell's law; the middle is flat, or magnifies.
 * Red and green hold the x and y shift (128 = none), which is what feDisplacementMap reads.
 */
export type LensShape = {
  /** Width of the curved rim in px, and how thick the glass is: thicker bends further. */
  bezel: number;
  depth: number;
  /** How much larger things look through the middle. */
  zoom?: number;
};

const GLASS = 1 / 1.5; // air to glass
/** The slope is infinite at the very rim, so the bend is capped here to keep the edge readable. */
const MAX_TILT = 1.35;

function rimShift(inward: number, { bezel, depth }: LensShape) {
  if (inward >= bezel) return 0;
  const u = 1 - Math.max(0, inward) / bezel;
  // Slope of the squircle profile (1 - u^4)^(1/4): flat for longer than a circle, then rolls off fast
  const slope = u ** 3 / Math.max(1e-4, (1 - u ** 4) ** 0.75);
  const tilt = Math.min(MAX_TILT, Math.atan(slope));
  return depth * Math.tan(tilt - Math.asin(GLASS * Math.sin(tilt)));
}

/** The map as a PNG data URL with the furthest shift in it, or null where there is no canvas. */
export function pillLensMap(width: number, height: number, shape: LensShape) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const r = height / 2;
  const pull = 1 - 1 / (shape.zoom ?? 1);
  const shifts = new Float32Array(width * height * 2);
  let reach = 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      // Nearest point on the pill's centre line; the rim's outward direction points away from it
      const dx = px - Math.min(Math.max(px, r), width - r);
      const dy = py - r;
      const dist = Math.hypot(dx, dy) || 1;
      // A raised rim shows what lies further in, so the sample moves towards the centre line
      const rim = Math.min(rimShift(r - dist, shape), dist);
      const i = (y * width + x) * 2;
      shifts[i] = -(dx / dist) * rim - (px - width / 2) * pull;
      shifts[i + 1] = -(dy / dist) * rim - (py - r) * pull;
      reach = Math.max(reach, Math.abs(shifts[i]), Math.abs(shifts[i + 1]));
    }
  }

  const image = ctx.createImageData(width, height);
  for (let i = 0, p = 0; i < shifts.length; i += 2, p += 4) {
    image.data[p] = 128 + (shifts[i] / reach) * 127;
    image.data[p + 1] = 128 + (shifts[i + 1] / reach) * 127;
    image.data[p + 2] = 128;
    image.data[p + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return { url: canvas.toDataURL("image/png"), reach };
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
