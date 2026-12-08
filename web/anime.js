// Airbender Arrow — 2D face (ours) — v2.1.0 — 2026-12-08
// Draws an original anime-style head over the person's head, driven by the face landmarks:
// head turn / tilt / nod, blinks, where the eyes look, eyebrows, mouth open / smile.
// Everything is drawn in "head units": 1 unit = the face width (cheek to cheek), origin between
// the eyes, x to the person's right side of the picture, y down.

import { faceSkinMode } from './skin.js';

const P = {
  eyeL: { top: 159, bottom: 145, inner: 133, outer: 33, iris: 468 },
  eyeR: { top: 386, bottom: 374, inner: 362, outer: 263, iris: 473 },
  browL: 105, browR: 334, mouthTop: 13, mouthBottom: 14, mouthLeft: 61, mouthRight: 291,
  nose: 1, between: 168, left: 234, right: 454, chin: 152, top: 10,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ema = (prev, v, k) => (prev === undefined ? v : prev + k * (v - prev));

export class Anime {
  constructor() { this.st = {}; this.eyeSample = null; this.skinSample = null; this.n = 0; }
  reset() { this.st = {}; }

  // per-frame face measurements, smoothed
  measure(lms, W, H) {
    const p = (i) => [lms[i].x * W, lms[i].y * H, lms[i].z * W];
    const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const L = p(P.left), R = p(P.right), mid = p(P.between), nose = p(P.nose), chin = p(P.chin), top = p(P.top);
    const w = Math.hypot(R[0] - L[0], R[1] - L[1], R[2] - L[2]);
    const roll = Math.atan2(R[1] - L[1], R[0] - L[0]);
    const cr = Math.cos(-roll), sr = Math.sin(-roll);
    const rot = (q) => [(q[0] - mid[0]) * cr - (q[1] - mid[1]) * sr, (q[0] - mid[0]) * sr + (q[1] - mid[1]) * cr];
    // yaw: where the nose sits between the two cheek edges (-1 .. 1); pitch: nose height vs eyes/chin
    const nl = rot(nose), ll = rot(L), rl = rot(R), cl = rot(chin), tl = rot(top);
    const yaw = clamp(((nl[0] - ll[0]) / Math.max(rl[0] - ll[0], 1)) * 2 - 1, -1, 1);
    const pitch = clamp((nl[1] / Math.max(cl[1] - tl[1], 1) - 0.18) * 4, -1, 1);
    const eye = (e) => {
      const width = d2(p(e.inner), p(e.outer));
      const open = clamp((d2(p(e.top), p(e.bottom)) / Math.max(width, 1) - 0.1) / 0.2, 0, 1);
      // gaze: iris position inside the eye (-1 .. 1)
      const a = rot(p(e.inner)), b = rot(p(e.outer)), ir = rot(p(e.iris)), t = rot(p(e.top)), bo = rot(p(e.bottom));
      const gx = clamp(((ir[0] - Math.min(a[0], b[0])) / Math.max(Math.abs(b[0] - a[0]), 1)) * 2 - 1, -1, 1);
      const gy = clamp(((ir[1] - t[1]) / Math.max(bo[1] - t[1], 1)) * 2 - 1, -1, 1);
      return { open, gx, gy };
    };
    const eL = eye(P.eyeL), eR = eye(P.eyeR);
    const mw = d2(p(P.mouthLeft), p(P.mouthRight));
    const mouthOpen = clamp((d2(p(P.mouthTop), p(P.mouthBottom)) / w - 0.01) / 0.18, 0, 1);
    const mouthWide = clamp((mw / w - 0.33) / 0.15, 0, 1);
    const ml = rot(p(P.mouthLeft)), mr = rot(p(P.mouthRight)), mt = rot(p(P.mouthTop));
    const smile = clamp(((mt[1] - (ml[1] + mr[1]) / 2) / w) * 12, -1, 1);
    const brow = clamp((((rot(p(P.eyeL.top))[1] - rot(p(P.browL))[1]) + (rot(p(P.eyeR.top))[1] - rot(p(P.browR))[1])) / 2 / w - 0.08) / 0.06, 0, 1);

    const s = this.st, k = 0.5;
    s.x = ema(s.x, mid[0], k); s.y = ema(s.y, mid[1], k); s.w = ema(s.w, w, 0.3);
    s.roll = ema(s.roll, roll, k); s.yaw = ema(s.yaw, yaw, k); s.pitch = ema(s.pitch, pitch, 0.4);
    // blinks must be quick: light smoothing
    s.openL = ema(s.openL, eL.open, 0.7); s.openR = ema(s.openR, eR.open, 0.7);
    s.gx = ema(s.gx, (eL.gx + eR.gx) / 2, 0.5); s.gy = ema(s.gy, (eL.gy + eR.gy) / 2, 0.5);
    s.mouth = ema(s.mouth, mouthOpen, 0.6); s.wide = ema(s.wide, mouthWide, 0.5); s.smile = ema(s.smile, smile, 0.4);
    s.brow = ema(s.brow, brow, 0.5);
    return s;
  }

  // eye and skin colour from the real face (every ~half second)
  sample(ctx, lms, W, H) {
    if (this.n++ % 15) return;
    const avg = (x, y, r) => {
      x = Math.round(x); y = Math.round(y); r = Math.max(1, Math.round(r));
      if (x < r || y < r || x > W - r || y > H - r) return null;
      const d = ctx.getImageData(x - r, y - r, 2 * r, 2 * r).data; let R = 0, G = 0, B = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
      return [R / n, G / n, B / n];
    };
    const w = this.st.w || 100;
    const iris = [P.eyeL.iris, P.eyeR.iris].map((i) => avg(lms[i].x * W, lms[i].y * H, w * 0.012)).filter(Boolean);
    if (iris.length) {
      const c = iris.reduce((a, b) => a.map((v, k) => v + b[k] / iris.length), [0, 0, 0]);
      this.eyeSample = this.eyeSample ? this.eyeSample.map((v, k) => v + 0.3 * (c[k] - v)) : c;
    }
    const f = faceSkinMode(ctx, lms, W, H); // most common colour inside the face mesh
    if (f) this.skinSample = this.skinSample ? this.skinSample.map((v, k) => v + 0.3 * (f[k] - v)) : f;
  }

  // colours for the 3D face: skin (picked, or anime-warm from the forehead) and eye colour
  colors(ctx, lms, W, H, S, skinRgb) {
    this.measure(lms, W, H);
    this.sample(ctx, lms, W, H);
    const skin = animeSkin(skinRgb || this.skinSample || [235, 200, 180]); // always a warm anime hue; the pick only sets how light
    const eye = S.eyeAuto && this.eyeSample ? vivid(this.eyeSample) : S.eyeColor;
    return { skin, eye };
  }

  // The airbender boy, drawn flat like the cartoon. Head units: 1 = face width; origin between the eyes; y down.
  draw(ctx, lms, W, H, S, skinRgb, blend) {
    const s = this.measure(lms, W, H);
    this.sample(ctx, lms, W, H);
    const tongue = blend?.tongueOut || 0;
    const u = s.w * S.animeSize * 0.92;
    const lw = Math.max(1.5, u * 0.016 * S.animeLine) / u; // ink line, in head units
    const ink = '#17110f';
    const base = animeSkin(skinRgb || this.skinSample || [235, 200, 180]).map((v, i) => v * 0.35 + [228, 179, 127][i] * 0.65); // cartoon tan
    const skin = toCss(base, 1.0), shade = toCss(base, 0.86), deep = toCss(base, 0.74);
    const eyeCol = S.eyeAuto && this.eyeSample ? darken(vivid(this.eyeSample), 0.35) : '#4a3328';
    const yaw = s.yaw, ay = Math.abs(yaw);
    const fx = (x, depth = 1) => x * (1 - 0.25 * ay * depth) + yaw * 0.2 * depth; // features slide with the turn
    const fy = (y, depth = 1) => y + s.pitch * 0.08 * depth;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // ---- body: collar and robe (upright, follows the head's position and only a little of its tilt) ----
    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.roll * 0.25); ctx.scale(u, u); ctx.translate(-yaw * 0.12, 0);
    this.body(ctx, lw, ink, shade);
    ctx.restore();

    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.roll); ctx.scale(u, u);
    ctx.lineWidth = lw * 1.6; ctx.strokeStyle = ink;

    // ---- ears (behind the head); the far one hides as the head turns ----
    for (const side of [-1, 1]) {
      if (side * yaw > 0.5) continue;
      const ex = fx(side * 0.93, -0.5), ey = fy(0.16, 0.3), k = 1 - Math.max(0, -side * yaw) * 0.3;
      ctx.save(); ctx.translate(ex, ey); ctx.scale(side * k, 1);
      ctx.beginPath();
      ctx.moveTo(-0.05, -0.2);
      ctx.bezierCurveTo(0.12, -0.36, 0.3, -0.22, 0.27, 0.02);
      ctx.bezierCurveTo(0.25, 0.22, 0.12, 0.34, -0.04, 0.26);
      ctx.closePath(); ctx.fillStyle = skin; ctx.fill(); ctx.stroke();
      // inner fold: a C curve
      ctx.lineWidth = lw * 1.1;
      ctx.beginPath(); ctx.moveTo(0.05, -0.14); ctx.bezierCurveTo(0.2, -0.18, 0.22, 0.02, 0.15, 0.1); ctx.bezierCurveTo(0.1, 0.16, 0.06, 0.12, 0.08, 0.04); ctx.stroke();
      ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(0.1, 0.0, 0.05, 0.09, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore(); ctx.lineWidth = lw * 1.6;
    }

    // ---- head: tall round skull, full cheeks, soft round chin (no point) ----
    const cx = (x) => fx(x, 0.25), chin = 0.86;
    const head = () => {
      ctx.beginPath();
      ctx.moveTo(cx(-0.9), fy(0.0, 0.2));
      ctx.bezierCurveTo(cx(-0.98), fy(-0.8, 0.2), cx(-0.58), fy(-1.34, 0.2), cx(0), fy(-1.34, 0.2));
      ctx.bezierCurveTo(cx(0.58), fy(-1.34, 0.2), cx(0.98), fy(-0.8, 0.2), cx(0.9), fy(0.0, 0.2));
      ctx.bezierCurveTo(cx(0.88), fy(0.42), fx(0.52, 0.7), fy(chin), fx(0, 0.8), fy(chin));
      ctx.bezierCurveTo(fx(-0.52, 0.7), fy(chin), cx(-0.88), fy(0.42), cx(-0.9), fy(0.0, 0.2));
      ctx.closePath();
    };
    head(); ctx.fillStyle = shade; ctx.fill();
    // flat cel light: the same shape nudged up-left, so a shadow crescent stays on the right side and under the jaw
    ctx.save(); head(); ctx.clip();
    ctx.save(); ctx.translate(-0.07, -0.05); head(); ctx.fillStyle = skin; ctx.fill(); ctx.restore();
    // arrow: wide shaft from the back of the crown to a big arrowhead; tip between the brows
    this.arrowPts = null;
    if (S.arrow) {
      const hh = 0.5 * S.head, hw = Math.min(0.2 * S.width, 0.8 * hh), tipY = -0.14 - 0.36 * S.lift, baseY = tipY - 0.28 * S.headLength;
      const ax = (x, y) => fx(x * (1 + 0.15 * (y + 0.3)), 0.6 + 0.4 * Math.min(1, (y + 1.4)));
      ctx.beginPath();
      ctx.moveTo(ax(-hw, -1.5), fy(-1.5, 0.4));
      ctx.lineTo(ax(-hw, baseY), fy(baseY, 0.6)); ctx.lineTo(ax(-hh, baseY), fy(baseY, 0.6));
      ctx.quadraticCurveTo(ax(-hh * 0.5, (baseY + tipY) / 2 - 0.02), fy((baseY + tipY) / 2 - 0.03), ax(0, tipY), fy(tipY));
      ctx.quadraticCurveTo(ax(hh * 0.5, (baseY + tipY) / 2 - 0.02), fy((baseY + tipY) / 2 - 0.03), ax(hh, baseY), fy(baseY, 0.6));
      ctx.lineTo(ax(hw, baseY), fy(baseY, 0.6)); ctx.lineTo(ax(hw, -1.5), fy(-1.5, 0.4));
      ctx.closePath();
      ctx.fillStyle = steel(S.color); ctx.fill();
      this.arrowPts = [[ax(-hw, -1.3), fy(-1.3, 0.4)], [ax(-hw, baseY), fy(baseY, 0.6)], [ax(-hh, baseY), fy(baseY, 0.6)], [ax(0, tipY), fy(tipY)], [ax(hh, baseY), fy(baseY, 0.6)], [ax(hw, baseY), fy(baseY, 0.6)], [ax(hw, -1.3), fy(-1.3, 0.4)]];
    }
    ctx.restore();
    head(); ctx.lineWidth = lw * 2.2; ctx.stroke(); ctx.lineWidth = lw * 1.6;

    // ---- brows: thick, tapered, a little arched ----
    for (const side of [-1, 1]) {
      const b = s.brow * 0.07, y0 = -0.3 - b;
      ctx.beginPath();
      ctx.moveTo(fx(side * 0.13), fy(y0 + 0.04));
      ctx.quadraticCurveTo(fx(side * 0.36), fy(y0 - 0.1), fx(side * 0.6), fy(y0 - 0.01));
      ctx.quadraticCurveTo(fx(side * 0.37), fy(y0 - 0.04), fx(side * 0.15), fy(y0 + 0.1));
      ctx.closePath(); ctx.fillStyle = '#2a1d17'; ctx.fill();
      ctx.lineWidth = lw; ctx.stroke(); ctx.lineWidth = lw * 1.6;
    }

    // ---- eyes ----
    for (const side of [-1, 1]) {
      const open = side < 0 ? s.openL : s.openR;
      const far = side * yaw < 0 ? 1 - 0.4 * ay : 1;
      this.eye(ctx, fx(side * 0.38), fy(0.0), side, open, far, eyeCol, ink, lw, s);
    }

    // ---- nose: little round tip with a nostril curve ----
    {
      const nx = fx(0.02, 1.35), ny = fy(0.36, 1.2);
      ctx.fillStyle = shade; ctx.beginPath(); ctx.ellipse(nx + 0.04, ny + 0.03, 0.08, 0.04, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.3;
      ctx.beginPath(); ctx.moveTo(nx + 0.06, ny - 0.12); ctx.bezierCurveTo(nx + 0.13, ny - 0.04, nx + 0.12, ny + 0.05, nx + 0.03, ny + 0.05); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(nx - 0.08, ny + 0.01); ctx.quadraticCurveTo(nx - 0.06, ny + 0.05, nx - 0.02, ny + 0.04); ctx.stroke();
    }

    // ---- mouth ----
    this.mouth(ctx, fx(0, 1.1), fy(0.6, 1.1), blend?.forceMouth ? { ...s, mouth: Math.max(s.mouth, blend.forceMouth) } : s, ink, lw, tongue);
    // screen positions of the eyes and the arrow, for the effects layer (Avatar-state glow)
    const cr = Math.cos(s.roll), sr = Math.sin(s.roll), M = (x, y) => [s.x + (x * cr - y * sr) * u, s.y + (x * sr + y * cr) * u];
    const mouthAt = M(fx(0, 1.1), fy(0.6, 1.1));
    this.anchors = { mouth: mouthAt, eyes: [-1, 1].map((sd) => { const [x, y] = M(fx(sd * 0.38), fy(0)); return { x, y, r: 0.2 * u }; }), arrow: this.arrowPts ? this.arrowPts.map(([x, y]) => M(x, y)) : null };
    ctx.restore();
    ctx.restore();
  }

  // gold collar with flared points over an orange robe; drawn in head units below the face
  body(ctx, lw, ink, neckShade) {
    const robe = '#c4561f', robeDark = '#9c3d1f', gold = '#e3b04f', goldDark = '#a8741c';
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 2;
    // robe: shoulders and chest down past the bottom of the picture
    ctx.beginPath();
    ctx.moveTo(-2.3, 4); ctx.lineTo(-2.15, 1.75);
    ctx.bezierCurveTo(-2.05, 1.3, -1.5, 1.15, -0.8, 1.1);
    ctx.lineTo(0.8, 1.1);
    ctx.bezierCurveTo(1.5, 1.15, 2.05, 1.3, 2.15, 1.75);
    ctx.lineTo(2.3, 4); ctx.closePath();
    ctx.fillStyle = robe; ctx.fill(); ctx.stroke();
    ctx.lineWidth = lw * 1.2; ctx.strokeStyle = robeDark;
    for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * 1.3, 1.7); ctx.quadraticCurveTo(sd * 1.4, 2.3, sd * 1.25, 3); ctx.stroke(); }
    ctx.strokeStyle = ink;
    // inside of the collar (dark gold) behind the neck
    ctx.beginPath(); ctx.ellipse(0, 1.05, 0.62, 0.2, 0, 0, Math.PI * 2); ctx.fillStyle = goldDark; ctx.fill();
    // neck
    ctx.beginPath(); ctx.moveTo(-0.33, 0.55); ctx.lineTo(-0.36, 1.2); ctx.lineTo(0.36, 1.2); ctx.lineTo(0.33, 0.55); ctx.closePath();
    ctx.fillStyle = neckShade; ctx.fill(); ctx.lineWidth = lw * 1.6; ctx.stroke();
    // collar: two wings that rise in points beside the neck and cross in a V at the front
    ctx.lineWidth = lw * 2;
    for (const sd of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sd * 0.05, 1.62);             // bottom of the V
      ctx.lineTo(sd * 0.42, 1.0);              // inner edge up the neck
      ctx.lineTo(sd * 0.5, 0.66);              // flared point
      ctx.quadraticCurveTo(sd * 0.75, 0.9, sd * 1.15, 1.08);
      ctx.quadraticCurveTo(sd * 1.35, 1.25, sd * 1.25, 1.42);
      ctx.quadraticCurveTo(sd * 0.7, 1.6, sd * 0.05, 1.62);
      ctx.closePath(); ctx.fillStyle = gold; ctx.fill(); ctx.stroke();
      // fold shadow
      ctx.beginPath(); ctx.moveTo(sd * 0.48, 0.8); ctx.quadraticCurveTo(sd * 0.62, 1.1, sd * 0.4, 1.35);
      ctx.strokeStyle = goldDark; ctx.lineWidth = lw * 1.2; ctx.stroke(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 2;
    }
  }

  eye(ctx, cx, cy, side, open, far, col, ink, lw, s) {
    const ew = 0.22 * far, eh = 0.17;
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = ink;
    if (open < 0.22) { // closed: a lid line that curves down, with a lash flick
      ctx.lineWidth = lw * 2.6;
      ctx.beginPath(); ctx.moveTo(-ew, -0.01); ctx.quadraticCurveTo(0, eh * 0.55, ew, -0.01); ctx.stroke();
      ctx.restore(); return;
    }
    const h = eh * (0.3 + 0.7 * open);
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(-ew, h * 0.15);
      ctx.bezierCurveTo(-ew * 0.9, -h * 1.15, ew * 0.9, -h * 1.15, ew, h * 0.05);
      ctx.bezierCurveTo(ew * 0.8, h * 0.95, -ew * 0.8, h * 0.95, -ew, h * 0.15);
      ctx.closePath();
    };
    shape(); ctx.fillStyle = '#fbf8f0'; ctx.fill();
    ctx.save(); shape(); ctx.clip();
    const ix = clamp(s.gx, -1, 1) * ew * 0.4, iy = clamp(s.gy, -1, 1) * h * 0.2 + h * 0.05;
    const ir = 0.13;
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(ix, iy, ir * 0.92 * far, ir, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#120b09'; ctx.beginPath(); ctx.ellipse(ix, iy, ir * 0.55 * far, ir * 0.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(ix + ir * 0.35, iy - ir * 0.4, ir * 0.3, ir * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(40,25,20,0.22)'; ctx.fillRect(-ew, -h * 1.3, ew * 2, h * 0.55); // lid shadow
    ctx.restore();
    // thick upper lid, thin lower line
    ctx.lineWidth = lw * 2.8;
    ctx.beginPath(); ctx.moveTo(-ew * 1.05, h * 0.18); ctx.bezierCurveTo(-ew * 0.9, -h * 1.15, ew * 0.9, -h * 1.15, ew * 1.08, h * 0.02); ctx.stroke();
    ctx.lineWidth = lw * 1.1;
    ctx.beginPath(); ctx.moveTo(-ew * 0.6, h * 0.78); ctx.quadraticCurveTo(0, h * 0.95, ew * 0.6, h * 0.78); ctx.stroke();
    ctx.restore();
  }

  mouth(ctx, cx, cy, s, ink, lw, tongue = 0) {
    const mw = 0.3 + s.wide * 0.06 + s.smile * 0.04, up = 0.04 + Math.max(0, s.smile) * 0.05;
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.7;
    const open = Math.max(s.mouth, tongue > 0.3 ? 0.25 : 0);
    if (open < 0.12) { // closed: the wide gentle smile, with a short lower-lip line under it
      ctx.beginPath(); ctx.moveTo(-mw, -up); ctx.quadraticCurveTo(0, 0.1, mw, -up); ctx.stroke();
      ctx.lineWidth = lw * 1.1;
      ctx.beginPath(); ctx.moveTo(-0.07, 0.15); ctx.quadraticCurveTo(0, 0.18, 0.07, 0.15); ctx.stroke();
    } else {
      const h = 0.06 + open * 0.24, w = mw * 0.85;
      ctx.beginPath();
      ctx.moveTo(-w, -up * 0.6);
      ctx.quadraticCurveTo(0, 0.03, w, -up * 0.6);
      ctx.bezierCurveTo(w * 0.85, h, -w * 0.85, h, -w, -up * 0.6);
      ctx.closePath();
      ctx.fillStyle = '#5a1a1c'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-w, -0.06, w * 2, 0.07); // top teeth
      ctx.fillStyle = '#d9606a'; ctx.beginPath(); ctx.ellipse(0, h * 0.95, w * 0.6, h * 0.4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(-w, -up * 0.6); ctx.quadraticCurveTo(0, 0.03, w, -up * 0.6); ctx.bezierCurveTo(w * 0.85, h, -w * 0.85, h, -w, -up * 0.6);
      ctx.stroke();
    }
    if (tongue > 0.05) { // tongue out: hangs over the lower lip
      const tl = 0.1 + tongue * 0.22, tw = 0.13;
      const ty = open < 0.12 ? 0.05 : 0.06 + open * 0.15;
      ctx.beginPath();
      ctx.moveTo(-tw, ty - 0.02);
      ctx.bezierCurveTo(-tw * 1.1, ty + tl, tw * 1.1, ty + tl, tw, ty - 0.02);
      ctx.closePath();
      ctx.fillStyle = '#e0707a'; ctx.fill(); ctx.lineWidth = lw * 1.5; ctx.stroke();
      ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(0, ty + 0.01); ctx.lineTo(0, ty + tl * 0.5); ctx.stroke();
    }
    ctx.restore();
  }
}

// the cartoon arrow is a muted steel blue; a picked colour is pulled toward it so it never looks neon
function steel(hex) {
  const a = hexRgb(hex || '#58b7ff'), b = [111, 143, 176];
  return rgbHex(a.map((v, i) => v * 0.15 + b[i] * 0.85));
}

function toCss(c, k = 1) { return `rgb(${Math.min(255, c[0] * k)}, ${Math.min(255, c[1] * k)}, ${Math.min(255, c[2] * k)})`; }
function hexRgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function rgbHex(c) { return '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function darken(h, k = 0.4) { return rgbHex(hexRgb(h).map((v) => v * (1 - k))); }
function lighten(h, k = 0.4) { return rgbHex(hexRgb(h).map((v) => v + (255 - v) * k)); }
function animeSkin(rgb) {
  const l = (Math.max(...rgb) + Math.min(...rgb)) / 510;
  const hex = hslHex(27, 0.62, Math.max(0.64, Math.min(0.8, l + 0.15))); // warm tan, like the cartoon
  return hexRgb(hex);
}
// camera eye colour is dull and dark; push it to an anime-bright version of the same hue
function vivid(rgb) {
  const [r, g, b] = rgb.map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hue = 0;
  if (mx !== mn) {
    const d = mx - mn;
    hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue *= 60; if (hue < 0) hue += 360;
  }
  return `hsl(${Math.round(hue)}, 70%, 45%)`.replace(/hsl\((\d+), (\d+)%, (\d+)%\)/, (_, h) => hslHex(+h, 0.7, 0.45));
}
function hslHex(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return rgbHex([f(0), f(8), f(4)].map((v) => v * 255));
}
