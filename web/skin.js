// Airbender Arrow — skin colour from the face mesh — v1.0.0 — 2026-12-08
// The skin colour is the MOST COMMON colour inside the face outline of the landmark wireframe,
// with the eyes + brows and the lips cut out. Shadows, shine, stubble, glasses rims and stray
// hair are each a minority of the face, so they lose the vote; an average would mix them in.
//
// How: every 2nd pixel inside the face goes into a 16-level-per-channel RGB histogram; each bin
// is scored with its 3x3x3 neighbours (so a colour split across a bin edge still wins), and the
// winner is the mean of the real pixels in that neighbourhood.

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
  152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
// brow top edge, then the eye's lower lid back again: one hole covers brow, lid and eye
const EYE_R = [70, 63, 105, 66, 107, 133, 155, 154, 153, 145, 144, 163, 7, 33];
const EYE_L = [300, 293, 334, 296, 336, 362, 382, 381, 380, 374, 373, 390, 249, 263];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// Returns [r, g, b] or null (face too small / off frame).
export function faceSkinMode(ctx, lms, W, H) {
  const pt = (i) => [lms[i].x * W, lms[i].y * H];
  const oval = OVAL.map(pt), holes = [EYE_R, EYE_L, LIPS].map((h) => h.map(pt));
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (const [x, y] of oval) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
  const bw = x1 - x0, bh = y1 - y0;
  if (bw < 20 || bh < 20) return null;
  const d = ctx.getImageData(x0, y0, bw, bh).data;
  const step = Math.max(1, Math.round(Math.sqrt((bw * bh) / 6000))); // ~6000 samples whatever the face size
  const count = new Uint32Array(4096), sum = new Float64Array(4096 * 3);
  let n = 0;
  for (let y = 0; y < bh; y += step) for (let x = 0; x < bw; x += step) {
    const X = x + x0 + 0.5, Y = y + y0 + 0.5;
    if (!inside(oval, X, Y) || holes.some((h) => inside(h, X, Y))) continue;
    const k = (y * bw + x) * 4, r = d[k], g = d[k + 1], b = d[k + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum < 25 || lum > 250) continue; // black holes and blown-out shine
    const bin = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    count[bin]++; sum[bin * 3] += r; sum[bin * 3 + 1] += g; sum[bin * 3 + 2] += b; n++;
  }
  if (n < 50) return null;
  let best = -1, bestScore = 0;
  const hood = (bin, fn) => {
    const r = bin >> 8, g = (bin >> 4) & 15, b = bin & 15;
    for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
      const R = r + dr, G = g + dg, B = b + db;
      if (R >= 0 && R < 16 && G >= 0 && G < 16 && B >= 0 && B < 16) fn((R << 8) | (G << 4) | B);
    }
  };
  for (let bin = 0; bin < 4096; bin++) {
    if (!count[bin]) continue;
    let s = 0; hood(bin, (q) => { s += count[q]; });
    if (s > bestScore) { bestScore = s; best = bin; }
  }
  let c = 0; const m = [0, 0, 0];
  hood(best, (q) => { c += count[q]; m[0] += sum[q * 3]; m[1] += sum[q * 3 + 1]; m[2] += sum[q * 3 + 2]; });
  return m.map((v) => v / c);
}
