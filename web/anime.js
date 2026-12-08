// Airbender Arrow — anime head — v1.6.1 — 2026-12-07
// Draws an original anime-style head over the person's head, driven by the face landmarks:
// head turn / tilt / nod, blinks, where the eyes look, eyebrows, mouth open / smile.
// Everything is drawn in "head units": 1 unit = the face width (cheek to cheek), origin between
// the eyes, x to the person's right side of the picture, y down.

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
    const f = avg(lms[151].x * W, lms[151].y * H, w * 0.03);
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

  draw(ctx, lms, W, H, S, skinRgb) {
    const s = this.measure(lms, W, H);
    this.sample(ctx, lms, W, H);
    const u = s.w * S.animeSize;
    const lw = Math.max(1.5, u * 0.012 * S.animeLine);
    const ink = '#2a1e22';
    // picked colour or camera sample: keeps its lightness, gets a warm anime skin hue (room light can be lavender)
    const base = animeSkin(skinRgb || this.skinSample || [235, 200, 180]);
    const skin = toCss(base, 1.04);
    const skinShade = toCss(base, 0.86);
    const eyeCol = S.eyeAuto && this.eyeSample ? vivid(this.eyeSample) : S.eyeColor;
    const hair = S.hairColor;
    const yaw = s.yaw, ay = Math.abs(yaw);
    const fx = (x, depth = 1) => x * (1 - 0.22 * ay) + yaw * 0.16 * depth; // features slide with the turn
    const fy = (y) => y + s.pitch * 0.07;

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.roll);
    ctx.scale(u, u);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';

    // --- back hair (behind the head) ---
    if (S.animeHair !== 'bald') {
      ctx.fillStyle = hair; ctx.strokeStyle = ink; ctx.lineWidth = lw / u;
      ctx.beginPath();
      if (S.animeHair === 'spiky') {
        const pts = [[-0.66, 0.2], [-0.78, -0.2], [-0.72, -0.55], [-0.55, -0.85], [-0.25, -1.05], [0.05, -1.08], [0.35, -1.0], [0.6, -0.8], [0.76, -0.5], [0.8, -0.15], [0.68, 0.2]];
        ctx.moveTo(fx(pts[0][0], -0.3), pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(fx(pts[i][0], -0.3), fy(pts[i][1]));
      } else {
        ctx.ellipse(fx(0, -0.3), fy(-0.28), 0.68, 0.72, 0, 0, Math.PI * 2);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    // --- ears ---
    ctx.fillStyle = skin; ctx.strokeStyle = ink; ctx.lineWidth = lw / u;
    for (const side of [-1, 1]) {
      const hidden = side * yaw > 0.55; // the far ear disappears behind the head
      if (hidden) continue;
      ctx.beginPath(); ctx.ellipse(fx(side * 0.53, -0.5), fy(0.12), 0.08, 0.14, side * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // --- head / face shape: round skull, soft cheeks, small pointed chin ---
    ctx.beginPath();
    ctx.moveTo(fx(-0.5, 0.2), fy(-0.05));
    ctx.bezierCurveTo(fx(-0.56, 0.2), fy(-0.7), fx(-0.28, 0.2), fy(-0.86), fx(0, 0.2), fy(-0.86));
    ctx.bezierCurveTo(fx(0.28, 0.2), fy(-0.86), fx(0.56, 0.2), fy(-0.7), fx(0.5, 0.2), fy(-0.05));
    ctx.bezierCurveTo(fx(0.52, 0.5), fy(0.5), fx(0.24, 0.9), fy(0.86), fx(0, 0.9), fy(0.94));
    ctx.bezierCurveTo(fx(-0.24, 0.9), fy(0.86), fx(-0.52, 0.5), fy(0.5), fx(-0.5, 0.2), fy(-0.05));
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -0.8, 0, 0.95);
    g.addColorStop(0, skin); g.addColorStop(1, skinShade);
    ctx.fillStyle = g; ctx.fill(); ctx.stroke();

    // --- blush ---
    ctx.fillStyle = 'rgba(255, 110, 130, 0.28)';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(fx(side * 0.3, 1), fy(0.33), 0.09, 0.045, 0, 0, Math.PI * 2); ctx.fill(); }

    // --- eyes ---
    for (const side of [-1, 1]) {
      const open = side < 0 ? s.openL : s.openR; // picture-left eye = person's right eye (unmirrored)
      const far = side * yaw < 0 ? 1 - 0.35 * ay : 1; // the eye turning away gets narrower
      this.eye(ctx, fx(side * 0.21, 1), fy(0.03), side, open, far, eyeCol, ink, lw / u, s);
    }

    // --- eyebrows ---
    ctx.strokeStyle = hair === '#ffffff' ? ink : darken(hair); ctx.lineWidth = (lw * 1.6) / u;
    for (const side of [-1, 1]) {
      const y = fy(-0.2 - s.brow * 0.06);
      ctx.beginPath(); ctx.moveTo(fx(side * 0.1, 1), y + 0.015); ctx.quadraticCurveTo(fx(side * 0.22, 1), y - 0.035, fx(side * 0.33, 1), y); ctx.stroke();
    }

    // --- nose: a small tick ---
    ctx.strokeStyle = 'rgba(42,30,34,0.6)'; ctx.lineWidth = lw / u;
    ctx.beginPath(); ctx.moveTo(fx(0.01, 1.3), fy(0.32)); ctx.lineTo(fx(-0.015, 1.3), fy(0.38)); ctx.stroke();

    // --- mouth ---
    this.mouth(ctx, fx(0, 1.2), fy(0.6), s, ink, lw / u);

    // --- front hair (bangs) ---
    if (S.animeHair === 'spiky') {
      ctx.fillStyle = hair; ctx.strokeStyle = ink; ctx.lineWidth = lw / u;
      ctx.beginPath();
      const bang = [[-0.56, -0.05], [-0.5, -0.45], [-0.42, -0.2], [-0.3, -0.5], [-0.2, -0.22], [-0.08, -0.52], [0.04, -0.24], [0.15, -0.55], [0.24, -0.25], [0.36, -0.52], [0.44, -0.2], [0.52, -0.42], [0.56, -0.05],
        [0.6, -0.6], [0.3, -0.92], [-0.1, -0.95], [-0.45, -0.8], [-0.62, -0.5]];
      ctx.moveTo(fx(bang[0][0], 0.6), fy(bang[0][1]));
      for (let i = 1; i < bang.length; i++) ctx.lineTo(fx(bang[i][0], 0.6), fy(bang[i][1]));
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // shine streak
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = (lw * 2) / u;
      ctx.beginPath(); ctx.arc(fx(0, 0.6), fy(-0.4), 0.42, Math.PI * 1.2, Math.PI * 1.5); ctx.stroke();
    } else if (S.animeHair === 'short') {
      ctx.fillStyle = hair; ctx.strokeStyle = ink; ctx.lineWidth = lw / u;
      ctx.beginPath();
      ctx.moveTo(fx(-0.52, 0.6), fy(-0.1));
      ctx.bezierCurveTo(fx(-0.6, 0.6), fy(-0.8), fx(0.6, 0.6), fy(-0.8), fx(0.52, 0.6), fy(-0.1));
      ctx.quadraticCurveTo(fx(0.3, 0.6), fy(-0.45), fx(-0.05, 0.6), fy(-0.38));
      ctx.quadraticCurveTo(fx(-0.35, 0.6), fy(-0.35), fx(-0.52, 0.6), fy(-0.1));
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (S.arrow) {
      // bald: blue arrow from the crown down to between the brows
      this.arrow(ctx, fx, fy, S, ink, lw / u);
    }
    ctx.restore();
  }

  eye(ctx, cx, cy, side, open, far, col, ink, lw, s) {
    const ew = 0.12 * far, eh = 0.13;
    ctx.save();
    ctx.translate(cx, cy);
    if (open < 0.2) { // closed: a soft curved line with lashes
      ctx.strokeStyle = ink; ctx.lineWidth = lw * 2;
      ctx.beginPath(); ctx.moveTo(-ew, 0); ctx.quadraticCurveTo(0, eh * 0.35, ew, 0); ctx.stroke();
      ctx.restore(); return;
    }
    const h = eh * (0.35 + 0.65 * open);
    // eye shape: flatter top, rounder bottom; outer corner lifted
    const shape = () => {
      ctx.beginPath();
      ctx.moveTo(-ew, h * 0.1);
      ctx.bezierCurveTo(-ew, -h * 1.05, ew, -h * 1.15, ew, -h * 0.05 * side);
      ctx.bezierCurveTo(ew, h * 0.95, -ew, h * 0.95, -ew, h * 0.1);
      ctx.closePath();
    };
    shape(); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.save(); shape(); ctx.clip();
    // iris follows the gaze
    const ix = s.gx * ew * 0.45 * (side === 0 ? 1 : 1), iy = s.gy * h * 0.25 + h * 0.08;
    const ir = 0.085;
    const g = ctx.createLinearGradient(0, iy - ir, 0, iy + ir);
    g.addColorStop(0, darken(col, 0.45)); g.addColorStop(0.55, col); g.addColorStop(1, lighten(col, 0.45));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(ix, iy, ir * 0.85 * far, ir, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#140c10';
    ctx.beginPath(); ctx.ellipse(ix, iy + ir * 0.05, ir * 0.38 * far, ir * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(ix - ir * 0.35, iy - ir * 0.4, ir * 0.3, ir * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(ix + ir * 0.35, iy + ir * 0.45, ir * 0.12, 0, Math.PI * 2); ctx.fill();
    // upper lid shadow
    ctx.fillStyle = 'rgba(60,40,60,0.18)'; ctx.fillRect(-ew, -h * 1.2, ew * 2, h * 0.5);
    ctx.restore();
    // thick upper lash line with a flick at the outer corner
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 3;
    ctx.beginPath(); ctx.moveTo(-ew * 1.02, h * 0.05);
    ctx.bezierCurveTo(-ew, -h * 1.05, ew, -h * 1.15, ew * 1.02, -h * 0.05 * side);
    ctx.stroke();
    ctx.lineWidth = lw * 2;
    const ox = side > 0 ? ew : -ew;
    ctx.beginPath(); ctx.moveTo(ox, -h * 0.1); ctx.lineTo(ox + side * 0.04, -h * 0.35); ctx.stroke();
    ctx.lineWidth = lw * 0.9;
    ctx.beginPath(); ctx.moveTo(-ew * 0.7, h * 0.82); ctx.quadraticCurveTo(0, h * 0.98, ew * 0.7, h * 0.82); ctx.stroke();
    ctx.restore();
  }

  mouth(ctx, cx, cy, s, ink, lw) {
    const mw = 0.07 + s.wide * 0.08;
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = ink; ctx.lineWidth = lw * 1.4;
    if (s.mouth < 0.12) { // closed: a small curve, up at the corners when smiling
      ctx.beginPath(); ctx.moveTo(-mw, -s.smile * 0.02); ctx.quadraticCurveTo(0, 0.02 + s.smile * 0.03, mw, -s.smile * 0.02); ctx.stroke();
    } else {
      const h = 0.03 + s.mouth * 0.14;
      ctx.beginPath();
      ctx.moveTo(-mw, -s.smile * 0.02);
      ctx.quadraticCurveTo(0, -0.012, mw, -s.smile * 0.02);
      ctx.quadraticCurveTo(mw * 0.9, h, 0, h);
      ctx.quadraticCurveTo(-mw * 0.9, h, -mw, -s.smile * 0.02);
      ctx.closePath();
      ctx.fillStyle = '#6e1f2e'; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = '#e8737f'; ctx.beginPath(); ctx.ellipse(0, h, mw * 0.65, h * 0.45, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-mw, -0.02, mw * 2, 0.022);
      ctx.restore();
      ctx.stroke();
    }
    ctx.restore();
  }

  arrow(ctx, fx, fy, S, ink, lw) {
    const hw = 0.06 * S.width, hh = 0.17 * S.head, tipY = -0.18 - S.lift * 0.15, baseY = tipY - 0.16 * S.headLength;
    ctx.beginPath();
    ctx.moveTo(fx(-hw, 0.4), fy(-0.86));
    ctx.lineTo(fx(-hw, 0.4), fy(baseY)); ctx.lineTo(fx(-hh, 0.4), fy(baseY));
    ctx.lineTo(fx(0, 0.4), fy(tipY));
    ctx.lineTo(fx(hh, 0.4), fy(baseY)); ctx.lineTo(fx(hw, 0.4), fy(baseY));
    ctx.lineTo(fx(hw, 0.4), fy(-0.86));
    ctx.closePath();
    ctx.globalAlpha = S.opacity;
    ctx.fillStyle = S.color; ctx.fill();
    ctx.globalAlpha = 1;
    if (S.outline) { ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke(); }
  }
}

function toCss(c, k = 1) { return `rgb(${Math.min(255, c[0] * k)}, ${Math.min(255, c[1] * k)}, ${Math.min(255, c[2] * k)})`; }
function hexRgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); }
function rgbHex(c) { return '#' + c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join(''); }
function darken(h, k = 0.4) { return rgbHex(hexRgb(h).map((v) => v * (1 - k))); }
function lighten(h, k = 0.4) { return rgbHex(hexRgb(h).map((v) => v + (255 - v) * k)); }
function animeSkin(rgb) {
  const l = (Math.max(...rgb) + Math.min(...rgb)) / 510;
  const hex = hslHex(28, 0.55, Math.max(0.7, Math.min(0.88, l + 0.2))); // light peach, like the cartoon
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
