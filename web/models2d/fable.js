// Dance-off 2D character "fable" — v1.2.0 — 2026-12-07
// A bald airbender-monk cartoon head drawn in 2D canvas, but posed in 3D: every feature is a set of
// points on a simple head model (three spheres: skull, cheeks, chin) that is rotated by the real head
// pose and projected flat. So the face turns, nods and tilts like a solid head, with flat cel colours
// and thick ink lines.
// Model units: 1 = drawn face width; origin = middle of the skull; x picture-right, y DOWN, z toward
// the camera.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ema = (p, v, k) => (p === undefined ? v : p + k * (v - p));
const TAU = Math.PI * 2;

// head volume: [cx, cy, cz, r]
const SKULL = 0.63;
const BALLS = [[0, 0, 0, SKULL], [0, 0.27, 0.1, 0.52], [0, 0.53, 0.22, 0.31]];
// front surface depth at (x, y)
function zf(x, y) {
  let best = -9;
  for (const [cx, cy, cz, r] of BALLS) {
    const d = r * r - (x - cx) * (x - cx) - (y - cy) * (y - cy);
    if (d > 0) { const z = cz + Math.sqrt(d); if (z > best) best = z; }
  }
  return best < -8 ? 0 : best;
}

const INK = '#1c1410', SHADOW = '#c98a5c', ARROW = '#6f8fb0';
const GOLD = '#e3aa3c', GOLD_DK = '#b47a26', ROBE = '#c9542a', ROBE_DK = '#9f3f1f';

function hull(pts) { // convex hull (monotone chain) of [x, y] points
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

export class Anime {
  constructor() { this.st = {}; this.glow = 0; this.anchors = null; this.arrowPts = null; }
  reset() { this.st = {}; }
  setGlow(v) { this.glow = clamp(+v || 0, 0, 1); }

  measure(lms, W, H, blend) {
    const p = (i) => [lms[i].x * W, lms[i].y * H, -lms[i].z * W];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const nrm = (a) => { const m = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / m, a[1] / m, a[2] / m]; };
    const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const b = (n) => (blend && blend[n]) || 0;
    const s = this.st;
    const L = p(234), R = p(454), top = p(10), chin = p(152), mid = p(168);
    const w = Math.hypot(R[0] - L[0], R[1] - L[1], R[2] - L[2]);
    let ex = nrm(sub(R, L));
    const dn = sub(chin, top);
    let ey = nrm(sub(dn, ex.map((v) => v * dot(dn, ex))));
    // smooth the pose, then square it up again
    const k = 0.5;
    s.ex = s.ex ? s.ex.map((v, i) => v + k * (ex[i] - v)) : ex;
    s.ey = s.ey ? s.ey.map((v, i) => v + k * (ey[i] - v)) : ey;
    ex = nrm(s.ex); ey = nrm(sub(s.ey, ex.map((v) => v * dot(s.ey, ex))));
    let ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]];
    if (ez[2] < 0) ez = ez.map((v) => -v); // mirrored picture: the face still looks at the camera
    s.w = ema(s.w, w, 0.3);
    // skull centre: half a face-width behind the point between the eyes
    s.ox = ema(s.ox, mid[0] - s.w * (0.03 * ey[0] + 0.5 * ez[0]), k);
    s.oy = ema(s.oy, mid[1] - s.w * (0.03 * ey[1] + 0.5 * ez[1]), k);
    s.X = ex; s.Y = ey; s.Z = ez;

    const eye = (inner, outer, topI, botI, iris, blink) => {
      const a = p(inner), o = p(outer), t = p(topI), bo = p(botI), ir = p(iris);
      const width = Math.max(d2(a, o), 1);
      const open = Math.min(clamp((d2(t, bo) / width - 0.08) / 0.14, 0, 1), clamp(1 - (blink - 0.2) / 0.5, 0, 1));
      const c = [(a[0] + o[0]) / 2, (a[1] + o[1]) / 2, (a[2] + o[2]) / 2], dv = sub(ir, c);
      const m = [(t[0] + bo[0]) / 2, (t[1] + bo[1]) / 2, (t[2] + bo[2]) / 2];
      return { open, gx: clamp(dot(dv, ex) / (width * 0.5), -1, 1), gy: clamp(dot(sub(ir, m), ey) / (width * 0.25), -1, 1) };
    };
    const e1 = eye(133, 33, 159, 145, 468, b('eyeBlinkRight')), e2 = eye(362, 263, 386, 374, 473, b('eyeBlinkLeft'));
    s.open1 = ema(s.open1, e1.open, 0.75); s.open2 = ema(s.open2, e2.open, 0.75);
    s.gx = ema(s.gx, (e1.gx + e2.gx) / 2, 0.5); s.gy = ema(s.gy, (e1.gy + e2.gy) / 2, 0.5);
    const mOpen = Math.max(clamp((d2(p(13), p(14)) / w - 0.012) / 0.16, 0, 1), clamp(b('jawOpen') * 1.3 - 0.05, 0, 1));
    const ml = p(61), mr = p(291), mt = p(13);
    const lmSmile = clamp(dot(sub(mt, [(ml[0] + mr[0]) / 2, (ml[1] + mr[1]) / 2, (ml[2] + mr[2]) / 2]), ey) / w * 10, 0, 1);
    const smile = blend ? (b('mouthSmileLeft') + b('mouthSmileRight')) / 2 : lmSmile;
    s.mouth = ema(s.mouth, mOpen, 0.65); s.smile = ema(s.smile, smile, 0.4);
    s.pucker = ema(s.pucker, b('mouthPucker'), 0.4);
    s.tongue = ema(s.tongue, b('tongueOut'), 0.5);
    const bu = (side) => b('browInnerUp') * 0.6 + b('browOuterUp' + side) * 0.4 - b('browDown' + side) * 0.6;
    s.brow1 = ema(s.brow1, bu('Right'), 0.5); s.brow2 = ema(s.brow2, bu('Left'), 0.5);
    return s;
  }

  draw(ctx, lms, W, H, S, skinRgb, blend) {
    const s = this.measure(lms, W, H, blend);
    const u = s.w * (S.animeSize || 1.1) * 1.13;
    const lw = Math.max(1.5, u * 0.026 * (S.animeLine || 1));
    const X = s.X, Y = s.Y, Z = s.Z, ox = s.ox, oy = s.oy, glow = this.glow;
    // warm cartoon tan; the picked colour only nudges it
    let sk = [228, 172, 126];
    if (skinRgb) sk = sk.map((v, i) => lerp(v, clamp(skinRgb[i], 0, 255), 0.15));
    const SKIN = `rgb(${sk.map(Math.round).join(',')})`;

    const P = (x, y, z) => [ox + u * (X[0] * x + Y[0] * y + Z[0] * z), oy + u * (X[1] * x + Y[1] * y + Z[1] * z), X[2] * x + Y[2] * y + Z[2] * z];
    const on = (x, y, out = 0.004) => P(x, y, zf(x, y) + out);                 // a point on the face
    const trace = (pts, close) => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); if (close) ctx.closePath(); };
    const fill = (pts, col) => { trace(pts, true); ctx.fillStyle = col; ctx.fill(); };
    const line = (pts, wd, col = INK, close = false) => { trace(pts, close); ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.stroke(); };
    const ring = (cx, cy, a, bb, n = 28, f) => { const o = []; for (let i = 0; i < n; i++) { const t = (i / n) * TAU; let dx = Math.cos(t) * a, dy = Math.sin(t) * bb; if (f) [dx, dy] = f(dx, dy, t); o.push(on(cx + dx, cy + dy)); } return o; };
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // ---------- body: robe, collar, neck (upright; leans a little with the head) ----------
    const roll = Math.atan2(X[1], X[0]);
    const bx = ox - Math.sin(roll) * u * 0.6 - Z[0] * u * 0.1, by = oy + u * (0.36 + 0.6 * Math.cos(roll));
    ctx.save();
    ctx.translate(bx, by); ctx.rotate(roll * 0.2); ctx.scale(u, u);
    const l = lw / u;
    const poly = (a, col, stroke = true) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i], a[i + 1]); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); if (stroke) { ctx.strokeStyle = INK; ctx.lineWidth = l; ctx.stroke(); } };
    // robe: both shoulders and the chest, down past the bottom of the picture
    ctx.beginPath();
    ctx.moveTo(-3.2, 5); ctx.lineTo(-3.0, 1.1);
    ctx.bezierCurveTo(-2.6, 0.3, -1.5, -0.12, -0.55, -0.34);
    ctx.lineTo(0.55, -0.34);
    ctx.bezierCurveTo(1.5, -0.12, 2.6, 0.3, 3.0, 1.1);
    ctx.lineTo(3.2, 5); ctx.closePath();
    ctx.fillStyle = ROBE; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = l; ctx.stroke();
    // robe shading and folds
    ctx.fillStyle = ROBE_DK;
    ctx.beginPath(); ctx.moveTo(-3.0, 1.1); ctx.bezierCurveTo(-2.3, 0.8, -1.8, 1.0, -1.7, 5); ctx.lineTo(-3.2, 5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = l * 0.7;
    ctx.beginPath(); ctx.moveTo(0.0, 0.3); ctx.quadraticCurveTo(0.55, 1.2, 0.5, 5); ctx.stroke();           // wrap-over edge
    ctx.beginPath(); ctx.moveTo(-1.25, 0.72); ctx.quadraticCurveTo(-1.05, 1.3, -1.2, 2.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.35, 0.78); ctx.quadraticCurveTo(1.2, 1.3, 1.36, 2.1); ctx.stroke();
    // collar, back part (inside, darker), seen behind the neck
    poly([-0.5, -0.4, -0.25, -0.46, 0.25, -0.46, 0.5, -0.4, 0.38, 0.2, -0.38, 0.2], GOLD_DK);
    // neck (in the chin's shadow) up into the head
    const nx = (ox - bx) / u, ny = (oy - by) / u; // head centre in body units
    ctx.save(); ctx.rotate(-roll * 0.2);
    ctx.beginPath(); ctx.moveTo(-0.2, 0.22); ctx.lineTo(nx * 0.9 - 0.2, ny + 0.5); ctx.lineTo(nx * 0.9 + 0.2, ny + 0.5); ctx.lineTo(0.2, 0.22); ctx.closePath();
    ctx.fillStyle = SHADOW; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = l; ctx.stroke();
    ctx.restore();
    // collar, front flaps: flared points beside the jaw, closing in a V
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx * 0.62, -0.46);                                            // flared tip beside the jaw
      ctx.quadraticCurveTo(sx * 0.26, -0.08, sx * -0.03, 0.3);                 // front edge down to the V
      ctx.quadraticCurveTo(sx * 0.26, 0.34, sx * 0.5, 0.2);                    // short hem: the band hugs the neck
      ctx.quadraticCurveTo(sx * 0.4, -0.1, sx * 0.62, -0.46);                  // outer edge stands up, then flares to the tip
      ctx.closePath();
      ctx.fillStyle = GOLD; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = l; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(sx * 0.5, -0.2); ctx.quadraticCurveTo(sx * 0.36, 0.06, sx * 0.16, 0.22);
      ctx.strokeStyle = GOLD_DK; ctx.lineWidth = l * 0.9; ctx.stroke();
    }
    ctx.restore();

    // ---------- head ----------
    const pts = [];
    for (const [cx, cy, cz, r] of BALLS) { const c = P(cx, cy, cz); for (let i = 0; i < 40; i++) { const t = (i / 40) * TAU; pts.push([c[0] + Math.cos(t) * r * u, c[1] + Math.sin(t) * r * u]); } }
    const head = hull(pts);

    const ear = (sx) => {
      const c = [sx * 0.62, 0.19, -0.04], ax = [sx * 0.9, 0, -0.44], rx = 0.19, ry = 0.27;
      const E = (t, k = 1, off = 0) => {
        const co = Math.cos(t), si = Math.sin(t);
        const a = (co * (co > 0 ? 1 : 0.8) * k + off) * rx, v = si * (si < 0 ? 1 : 0.86) * k * ry + (co > 0 ? 0 : 0); // rounder top, shorter lobe
        return P(c[0] + ax[0] * a, c[1] + v - 0.03 * co, c[2] + ax[2] * a);
      };
      const out = []; for (let i = 0; i < 28; i++) out.push(E((i / 28) * TAU));
      fill(out, SKIN); line(out, lw, INK, true);
      const inn = []; for (let i = 0; i < 22; i++) inn.push(E((i / 22) * TAU, 0.62, 0.12));
      fill(inn, SHADOW);
      const cl = []; for (let i = 0; i <= 14; i++) cl.push(E(-2.0 + (i / 14) * 3.6, 0.66, 0.1));   // the "C" ridge
      line(cl, lw * 0.7);
      line([E(2.6, 0.3, 0.02), E(1.2, 0.34, 0.06), E(0.2, 0.3, 0.1)], lw * 0.55);
    };
    const earFront = (sx) => X[2] * sx * 0.62 - Z[2] * 0.04 > 0.12; // near-side ear sits in front of the head
    for (const sx of [-1, 1]) if (!earFront(sx)) ear(sx);

    // skin with a cel shadow down one side and under the cheeks
    fill(head, SHADOW);
    ctx.save(); trace(head, true); ctx.clip();
    ctx.save(); ctx.translate(u * 0.075, -u * 0.05); fill(head, SKIN); ctx.restore();

    // arrow: from the back of the crown, over the top, to a point between the brows (on the skull ball)
    if (S.arrow !== false) {
      const hw = 0.104 * (S.width || 1.3), hh = 0.34 * (S.head || 1);
      const tip = (99 - (S.lift ?? 0.5) * 12) * Math.PI / 180, base = tip - 0.3 * (S.headLength || 1.81);
      const A = (x, phi) => {
        const r = Math.sqrt(Math.max(SKULL * SKULL - x * x, 0.0001));
        const q = P(x, -r * Math.cos(phi), r * Math.sin(phi));
        if (q[2] < 0) { const dx = q[0] - ox, dy = q[1] - oy, m = Math.hypot(dx, dy) || 1; q[0] = ox + dx / m * SKULL * u; q[1] = oy + dy / m * SKULL * u; } // behind: slide to the edge
        return q;
      };
      const left = [], right = [];
      for (let ph = -2.0; ph < base; ph += 0.08) { if (-Y[2] * Math.cos(ph) + Z[2] * Math.sin(ph) < -0.02) continue; left.push(A(-hw, ph)); right.push(A(hw, ph)); }
      left.push(A(-hw, base)); right.push(A(hw, base));
      for (let i = 0; i <= 8; i++) { const t = i / 8; left.push(A(-hh * (1 - t), lerp(base, tip, t))); right.push(A(hh * (1 - t), lerp(base, tip, t))); }
      const shape = left.concat(right.reverse());
      if (glow > 0) { ctx.save(); ctx.shadowColor = '#bfe9ff'; ctx.shadowBlur = u * 0.25 * glow; fill(shape, mix(ARROW, '#eefaff', glow)); ctx.restore(); }
      else fill(shape, ARROW);
      this.arrowPts = shape.map((q) => [q[0], q[1]]);
    } else this.arrowPts = null;

    // brows: thick tapered strokes
    const eyeY = 0.2, eyeX = 0.25, ea = 0.14, eb = 0.112;
    for (const sx of [-1, 1]) {
      const lift = (sx < 0 ? s.brow1 : s.brow2) || 0;
      const upr = [], lwr = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10, x = sx * (0.085 + 0.32 * t);
        const y = 0.035 - 0.085 * Math.sin(Math.PI * (0.12 + 0.7 * t)) + 0.05 * t * t - lift * 0.06 + Math.max(0, -lift) * 0.03 * (1 - t);
        const th = 0.012 + 0.036 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.95)) * (1 - 0.55 * t);
        upr.push(on(x, y - th)); lwr.push(on(x, y + th));
      }
      fill(upr.concat(lwr.reverse()), INK);
    }

    // eyes
    const eyeGlow = glow > 0 ? mix('#f3efe6', '#e6f7ff', glow) : '#f3efe6';
    for (const sx of [-1, 1]) {
      const open = clamp(sx < 0 ? s.open1 : s.open2, 0, 1);
      const cx = sx * eyeX;
      if (open < 0.18) { // closed: one soft lash line
        const c = []; for (let i = 0; i <= 10; i++) { const t = i / 10 * 2 - 1; c.push(on(cx + t * ea * 1.02, eyeY + 0.05 - 0.035 * t * t * (s.smile > 0.4 ? -1 : 1) + (s.smile > 0.4 ? -0.03 : 0))); }
        line(c, lw * 1.25);
        continue;
      }
      const topK = lerp(0.25, 1, open);                                           // upper lid comes down
      const shape = ring(cx, eyeY, ea, eb, 30, (dx, dy) => [dx, dy < 0 ? dy * topK : dy * 0.86]);
      ctx.save();
      if (glow > 0) { ctx.shadowColor = '#bfe9ff'; ctx.shadowBlur = u * 0.2 * glow; }
      fill(shape, eyeGlow); ctx.restore();
      ctx.save(); trace(shape, true); ctx.clip();
      if (glow < 0.6) {
        const ix = cx + clamp(s.gx, -1, 1) * 0.04 - sx * 0.012, iy = eyeY + 0.004 + clamp(s.gy, -1, 1) * 0.03;
        ctx.globalAlpha = 1 - glow / 0.6;
        fill(ring(ix, iy, 0.088, 0.088, 24), '#5d3f2e');
        fill(ring(ix, iy, 0.052, 0.052, 20), '#1b100c');
        fill(ring(ix - 0.034, iy - 0.036, 0.022, 0.022, 12), '#ffffff');
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // lids: heavy on top, light underneath
      const lidTop = [], lidLow = [];
      for (let i = 0; i <= 16; i++) { const t = Math.PI * (1.04 - 1.08 * (i / 16)); lidTop.push(on(cx + Math.cos(t) * ea * 1.02, eyeY - Math.max(Math.sin(t), -0.2) * eb * topK)); }
      for (let i = 0; i <= 10; i++) { const t = Math.PI * (0.2 + 0.6 * (i / 10)); lidLow.push(on(cx + Math.cos(t) * ea, eyeY + Math.sin(t) * eb * 0.86)); }
      line(lidTop, lw * 1.3); line(lidLow, lw * 0.6);
    }

    // nose: a small hook with a nostril curve, shadow underneath (pushed out so it slides when the head turns)
    {
      const N = (x, y, o) => P(x, y, zf(0, y) + o);
      fill([N(-0.05, 0.5, 0.02), N(0, 0.485, 0.03), N(0.055, 0.5, 0.02), N(0.04, 0.53, 0.01), N(-0.035, 0.53, 0.01)], SHADOW);
      line([N(0.03, 0.36, 0.03), N(0.052, 0.43, 0.07), N(0.045, 0.475, 0.085), N(0.012, 0.497, 0.08), N(-0.03, 0.487, 0.06)], lw * 0.8);
      line([N(-0.052, 0.455, 0.05), N(-0.062, 0.48, 0.045), N(-0.045, 0.495, 0.045)], lw * 0.65);
    }

    // mouth
    {
      const my = 0.62, sm = clamp(s.smile, 0, 1), op = clamp(s.mouth, 0, 1), tg = clamp(s.tongue || 0, 0, 1);
      const mw = clamp(0.2 + sm * 0.04 - (s.pucker || 0) * 0.08, 0.08, 0.26), up = 0.028 + sm * 0.035;
      const M = (x, y, o = 0.004) => on(x, my + y, o);
      const curve = (dip, n = 14) => { const c = []; for (let i = 0; i <= n; i++) { const t = i / n * 2 - 1; c.push(M(t * mw, -up + (up + dip) * (1 - t * t))); } return c; };
      if (op < 0.1) {
        fill([M(-0.055, 0.105), M(0, 0.096), M(0.055, 0.105), M(0.03, 0.122), M(-0.03, 0.122)], SHADOW);     // lower-lip shadow
        line(curve(0.022), lw * 0.95);
      } else {
        const h = 0.05 + op * 0.2;
        const topC = curve(0.0), botC = curve(h).reverse(), shape = topC.concat(botC);
        fill(shape, '#6a1c28');
        ctx.save(); trace(shape, true); ctx.clip();
        fill([M(-mw, -up - 0.02), M(mw, -up - 0.02), M(mw * 0.9, 0.03), M(0, 0.04), M(-mw * 0.9, 0.03)], '#fbf6ee');   // top teeth
        fill(ring(0, my + h + 0.01, mw * 0.62, h * 0.5, 18), '#e2707c');                                              // tongue inside
        ctx.restore();
        line(shape, lw * 0.9, INK, true);
      }
      for (const sx of [-1, 1]) line([M(sx * (mw - 0.012), -up + 0.012), M(sx * (mw + 0.022), -up - 0.012), M(sx * (mw + 0.03), -up - 0.045)], lw * 0.7); // smile ticks
      if (tg > 0.15) { // tongue out, over the lower lip
        const len = 0.1 + 0.16 * tg, y0 = op < 0.1 ? 0 : 0.03, tw = Math.min(mw * 0.55, 0.11);
        const t = []; for (let i = 0; i <= 14; i++) { const a = Math.PI * (i / 14); t.push(M(-Math.cos(a) * tw, y0 + len - tw + Math.sin(a) * tw, 0.02)); }
        const shape = [M(-tw, y0, 0.02), ...t, M(tw, y0, 0.02)];
        fill(shape, '#e8697a'); line(shape, lw * 0.8);
        line([M(0, y0 + 0.02, 0.02), M(0, y0 + len - tw * 0.5, 0.02)], lw * 0.5, '#b94456');
      }
    }
    { const a = on(-eyeX, eyeY), b2 = on(eyeX, eyeY), r = Math.hypot(a[0] - b2[0], a[1] - b2[1]) * 0.32; // for the shared effects layer
      const mo = on(0, 0.62); this.anchors = { mouth: [mo[0], mo[1]], eyes: [a, b2].map((q) => ({ x: q[0], y: q[1], r })), arrow: this.arrowPts, arrowDone: true }; }
    ctx.restore(); // head clip
    line(head, lw * 1.15, INK, true);
    for (const sx of [-1, 1]) if (earFront(sx)) ear(sx);
    ctx.restore();
  }
}

function mix(a, b, t) {
  const h = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const x = h(a), y = h(b);
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`;
}
