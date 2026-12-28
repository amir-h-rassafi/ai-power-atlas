/** The kit's texture for canvas and SVG: wavy engraved lines whose thickness carries a value, and ripple lines along coasts. */
export const PITCH = 5;

/** Height of engraved line `k` at `x`. All shapes share these lines, so the texture runs unbroken across borders. */
const wave = (k: number, x: number): number => k * PITCH + 1.7 * Math.sin(x / 15 + k * 0.16) + 3.2 * Math.sin(x / 88 - k * 0.07);

/** Thickness of a line for a weight from 0 to 1. The gap never closes, so the texture stays visible at full weight. */
export const thickness = (weight: number): number => 0.55 + Math.max(0, Math.min(1, weight)) * (PITCH - 1.7);

/**
 * Cut the engraved lines to the shapes, once per layout. `owner` says which shape covers a pixel, or -1.
 * Afterwards each shape is a single path to stroke, which is fast enough to animate line thickness.
 */
export function cutLines(width: number, height: number, count: number, owner: (x: number, y: number) => number): Path2D[] {
  const paths = Array.from({ length: count }, () => new Path2D());
  for (let k = -2; k * PITCH < height + 6; k++) {
    let on = -1;
    let bent = 0;
    for (let x = 0; x <= width; x++) {
      const y = wave(k, x);
      const now = x < width && y >= 0 && y < height ? owner(x, Math.round(y)) : -1;
      if (now !== on) {
        if (on >= 0) paths[on].lineTo(x, y);
        if (now >= 0) paths[now].moveTo(x, y);
        on = now; bent = x;
      } else if (on >= 0 && x - bent >= 6) { paths[on].lineTo(x, y); bent = x; }
    }
  }
  return paths;
}

/** Ripple lines off a coast, as on engraved charts. Draw before filling the land. */
export function shore(ctx: CanvasRenderingContext2D, land: Path2D, line: string, sea: string): void {
  ctx.lineJoin = 'round';
  for (const [reach, ink] of [[13, 0.7], [8, 0.9], [4, 1.1]]) {
    ctx.strokeStyle = line; ctx.lineWidth = reach * 2 + ink; ctx.stroke(land);
    ctx.strokeStyle = sea; ctx.lineWidth = reach * 2 - ink; ctx.stroke(land);
  }
}

/** Add the texture as SVG fills: fill="url(#weave-us)", and the same for china, rest, lead and behind. */
export function weaveDefs(): void {
  const lines = ['us', 'china', 'rest', 'lead', 'behind'].map((t) => `<pattern id="weave-${t}" width="48" height="6" patternUnits="userSpaceOnUse"><path d="M-12 3Q0 .6 12 3T36 3T60 3" fill="none" stroke="var(--${t})" stroke-width="1.5"/></pattern>`);
  document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${lines.join('')}</defs></svg>`);
}
