// Codex airbender — lightweight, landmark-driven 2D cel character.
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, k) => a == null ? b : mix(a, b, k);

const LM = {
  templeL: 234, templeR: 454, crown: 10, chin: 152, eyes: 168, nose: 1,
  mouthL: 61, mouthR: 291, mouthT: 13, mouthB: 14,
  leftEye: { outer: 33, inner: 133, top: 159, bottom: 145, iris: 468 },
  rightEye: { outer: 263, inner: 362, top: 386, bottom: 374, iris: 473 },
};

function warmSkin(rgb) {
  const source = rgb || [232, 177, 126];
  return source.map((v, i) => Math.round(mix(v, [235, 181, 128][i], 0.72)));
}
function css(c, f = 1) { return `rgb(${c.map((v) => Math.round(clamp(v * f, 0, 255))).join(',')})`; }
function path(ctx, points) {
  ctx.beginPath();
  for (const [op, ...v] of points) ctx[op](...v);
  ctx.closePath();
}

export class Anime {
  constructor() { this.state = null; this.glow = 0; }
  reset() { this.state = null; }
  setGlow(v) { this.glow = clamp(v); }

  measure(lms, W, H, blend) {
    const p = (i) => ({ x: lms[i].x * W, y: lms[i].y * H, z: lms[i].z * W });
    const L = p(LM.templeL), R = p(LM.templeR), C = p(LM.eyes), N = p(LM.nose);
    const top = p(LM.crown), chin = p(LM.chin);
    const width = Math.hypot(R.x - L.x, R.y - L.y, R.z - L.z);
    const roll = Math.atan2(R.y - L.y, R.x - L.x);
    const cr = Math.cos(-roll), sr = Math.sin(-roll);
    const local = (q) => ({ x: (q.x - C.x) * cr - (q.y - C.y) * sr, y: (q.x - C.x) * sr + (q.y - C.y) * cr });
    const ll = local(L), rr = local(R), nn = local(N), tt = local(top), cc = local(chin);
    const yaw = clamp(((nn.x - ll.x) / Math.max(1, rr.x - ll.x) - 0.5) * 2.25, -1, 1);
    const pitch = clamp(((nn.y - tt.y) / Math.max(1, cc.y - tt.y) - 0.52) * 3.2, -1, 1);
    const eye = (e, blinkName) => {
      const a = local(p(e.outer)), b = local(p(e.inner)), t = local(p(e.top)), d = local(p(e.bottom)), ir = local(p(e.iris));
      const ew = Math.max(1, Math.abs(a.x - b.x));
      const raw = clamp((Math.abs(d.y - t.y) / ew - 0.045) / 0.25);
      const blink = blend?.[blinkName] ?? 0;
      return {
        open: Math.min(raw, 1 - clamp((blink - 0.08) / 0.72)),
        gx: clamp(((ir.x - Math.min(a.x, b.x)) / ew - 0.5) * 2, -1, 1),
        gy: clamp(((ir.y - t.y) / Math.max(1, d.y - t.y) - 0.5) * 2, -1, 1),
      };
    };
    const el = eye(LM.leftEye, 'eyeBlinkRight'), er = eye(LM.rightEye, 'eyeBlinkLeft');
    const ml = local(p(LM.mouthL)), mr = local(p(LM.mouthR)), mt = local(p(LM.mouthT)), mb = local(p(LM.mouthB));
    const jaw = Math.max(clamp((Math.abs(mb.y - mt.y) / width - 0.01) / 0.15), blend?.jawOpen || 0);
    const smileBlend = ((blend?.mouthSmileLeft || 0) + (blend?.mouthSmileRight || 0)) * 0.5;
    const smileLandmark = clamp(((mt.y - (ml.y + mr.y) * 0.5) / width) * 11, -0.4, 1);
    const brow = clamp((blend?.browInnerUp || 0) + ((blend?.browOuterUpLeft || 0) + (blend?.browOuterUpRight || 0)) * 0.25);
    const next = { x: C.x, y: C.y, width, roll, yaw, pitch, openL: el.open, openR: er.open,
      gx: (el.gx + er.gx) * 0.5, gy: (el.gy + er.gy) * 0.5,
      jaw, smile: Math.max(smileLandmark, smileBlend), brow };
    if (!this.state) return (this.state = next);
    const s = this.state;
    for (const k of ['x', 'y', 'roll']) s[k] = smooth(s[k], next[k], 0.5);
    s.width = smooth(s.width, width, 0.32);
    for (const k of ['yaw', 'pitch', 'gx', 'gy', 'smile', 'brow']) s[k] = smooth(s[k], next[k], 0.45);
    for (const k of ['openL', 'openR', 'jaw']) s[k] = smooth(s[k], next[k], 0.72);
    return s;
  }

  draw(ctx, lms, W, H, S, skinRgb, blend) {
    if (!lms?.[473]) return;
    const s = this.measure(lms, W, H, blend || {});
    const u = s.width * (S.animeSize ?? 1) * 0.98;
    const line = Math.max(1.6 / u, 0.018 * (S.animeLine ?? 1));
    const ink = '#201713', skinRgbWarm = warmSkin(skinRgb), skin = css(skinRgbWarm), skinShade = css(skinRgbWarm, 0.82);
    const feature = (x, depth = 1) => x * (1 - Math.abs(s.yaw) * 0.22 * depth) + s.yaw * 0.19 * depth;
    const vert = (y, depth = 1) => y + s.pitch * 0.075 * depth;

    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.translate(s.x, s.y); ctx.rotate(s.roll * 0.2); ctx.scale(u, u);
    this.drawOutfit(ctx, line, ink, skinShade, s.yaw);
    ctx.restore();

    ctx.save();
    ctx.translate(s.x, s.y); ctx.rotate(s.roll); ctx.scale(u, u);
    ctx.strokeStyle = ink; ctx.lineWidth = line * 1.9;

    // Large C-shaped ears sit behind the head and remain visible at three-quarter turns.
    for (const side of [-1, 1]) {
      const far = side * s.yaw < 0 ? 1 - Math.abs(s.yaw) * 0.48 : 1;
      ctx.save(); ctx.translate(feature(side * 0.93, -0.2), vert(0.04, 0.2)); ctx.scale(side * far, 1);
      path(ctx, [['moveTo', 0.02, -0.24], ['bezierCurveTo', 0.28, -0.35, 0.34, -0.08, 0.27, 0.15],
        ['bezierCurveTo', 0.21, 0.36, 0.01, 0.38, -0.08, 0.2], ['bezierCurveTo', -0.13, 0.08, -0.1, -0.14, 0.02, -0.24]]);
      ctx.fillStyle = skin; ctx.fill(); ctx.stroke();
      ctx.lineWidth = line * 1.25;
      ctx.beginPath(); ctx.moveTo(0.03, -0.14); ctx.bezierCurveTo(0.2, -0.24, 0.25, -0.03, 0.15, 0.06);
      ctx.bezierCurveTo(0.07, 0.13, 0.06, 0.22, 0.17, 0.22); ctx.stroke();
      ctx.restore();
    }

    // A broad egg-shaped skull with full cheeks and a horizontal, rounded chin.
    const head = () => path(ctx, [
      ['moveTo', feature(-0.9, 0.2), vert(0.04, 0.2)],
      ['bezierCurveTo', feature(-0.94, 0.2), vert(-0.69, 0.2), feature(-0.61, 0.2), vert(-1.37, 0.2), feature(0, 0.2), vert(-1.42, 0.2)],
      ['bezierCurveTo', feature(0.61, 0.2), vert(-1.37, 0.2), feature(0.94, 0.2), vert(-0.69, 0.2), feature(0.9, 0.2), vert(0.04, 0.2)],
      ['bezierCurveTo', feature(0.88, 0.35), vert(0.45, 0.5), feature(0.54, 0.72), vert(0.82, 0.75), feature(0.18, 0.8), vert(0.91, 0.7)],
      ['bezierCurveTo', feature(-0.18, 0.8), vert(0.91, 0.7), feature(-0.54, 0.72), vert(0.82, 0.75), feature(-0.88, 0.35), vert(0.45, 0.5)],
      ['bezierCurveTo', feature(-0.93, 0.2), vert(0.28, 0.2), feature(-0.92, 0.2), vert(0.13, 0.2), feature(-0.9, 0.2), vert(0.04, 0.2)],
    ]);
    head(); ctx.fillStyle = skinShade; ctx.fill();
    ctx.save(); head(); ctx.clip(); ctx.translate(-0.055, -0.045); head(); ctx.fillStyle = skin; ctx.fill(); ctx.restore();

    if (S.arrow !== false) {
      const shaft = 0.155 * (S.width ?? 1.3), wing = 0.39 * (S.head ?? 1);
      const tip = -0.2 - 0.25 * (S.lift ?? 0.5), base = tip - 0.25 * (S.headLength ?? 1.81);
      ctx.save(); head(); ctx.clip();
      if (this.glow) { ctx.shadowColor = '#bfeaff'; ctx.shadowBlur = 0.16 * this.glow * u; }
      path(ctx, [['moveTo', feature(-shaft, 0.45), -1.62], ['lineTo', feature(-shaft, 0.55), base],
        ['lineTo', feature(-wing, 0.62), base], ['lineTo', feature(0, 0.82), tip],
        ['lineTo', feature(wing, 0.62), base], ['lineTo', feature(shaft, 0.55), base], ['lineTo', feature(shaft, 0.45), -1.62]]);
      ctx.fillStyle = this.glow > 0.75 ? '#d7f3ff' : '#6f8fb0'; ctx.fill(); ctx.restore();
    }
    head(); ctx.lineWidth = line * 2.25; ctx.stroke();

    // Tapered brows, animated independently enough to keep an expressive silhouette.
    for (const side of [-1, 1]) {
      const y = vert(-0.31 - s.brow * 0.08, 0.9);
      path(ctx, [['moveTo', feature(side * 0.12), y + 0.05], ['quadraticCurveTo', feature(side * 0.36), y - 0.12, feature(side * 0.61), y - 0.025],
        ['quadraticCurveTo', feature(side * 0.39), y - 0.06, feature(side * 0.15), y + 0.1]]);
      ctx.fillStyle = '#2a1b14'; ctx.fill();
    }

    this.drawEye(ctx, feature(-0.37), vert(-0.015), s.openL, s, line, ink, -1, 1 - Math.max(0, s.yaw) * 0.35);
    this.drawEye(ctx, feature(0.37), vert(-0.015), s.openR, s, line, ink, 1, 1 - Math.max(0, -s.yaw) * 0.35);

    // Small raised nose and asymmetrical nostril curl.
    const nx = feature(0.02, 1.25), ny = vert(0.35, 1.2);
    ctx.fillStyle = skinShade; ctx.beginPath(); ctx.ellipse(nx + 0.015, ny + 0.035, 0.105, 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = line * 1.25;
    ctx.beginPath(); ctx.moveTo(nx + 0.045, ny - 0.13); ctx.bezierCurveTo(nx + 0.13, ny - 0.025, nx + 0.1, ny + 0.07, nx + 0.01, ny + 0.055); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(nx - 0.09, ny + 0.02); ctx.quadraticCurveTo(nx - 0.055, ny + 0.065, nx - 0.01, ny + 0.045); ctx.stroke();

    this.drawMouth(ctx, feature(0, 1.1), vert(0.61, 1.1), s, blend?.tongueOut || 0, line, ink);
    ctx.restore();
  }

  drawEye(ctx, x, y, open, s, line, ink, side, far) {
    const w = 0.255 * far, h = 0.215;
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = ink;
    if (open < 0.18) {
      ctx.lineWidth = line * 2.5; ctx.beginPath(); ctx.moveTo(-w, 0); ctx.quadraticCurveTo(0, 0.11, w, 0); ctx.stroke(); ctx.restore(); return;
    }
    const oh = h * (0.3 + open * 0.7);
    const shape = () => path(ctx, [['moveTo', -w, 0.02], ['bezierCurveTo', -w * 0.8, -oh, w * 0.76, -oh, w, 0],
      ['bezierCurveTo', w * 0.82, oh * 0.8, -w * 0.82, oh * 0.82, -w, 0.02]]);
    shape(); ctx.fillStyle = '#fffaf0'; ctx.fill();
    ctx.save(); shape(); ctx.clip();
    const ix = clamp(s.gx, -1, 1) * w * 0.32, iy = clamp(s.gy, -1, 1) * oh * 0.18;
    if (this.glow) { ctx.shadowColor = '#ccefff'; ctx.shadowBlur = 0.1 * this.glow * 100; }
    ctx.fillStyle = this.glow > 0.7 ? '#e5f7ff' : '#6b4934'; ctx.beginPath(); ctx.ellipse(ix, iy, 0.115 * far, 0.135, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#17100d'; ctx.beginPath(); ctx.ellipse(ix, iy + 0.005, 0.058 * far, 0.078, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ix - side * 0.035, iy - 0.052, 0.035, 0.04, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f1c28d'; ctx.beginPath(); ctx.ellipse(ix + side * 0.045, iy + 0.06, 0.018, 0.012, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.lineWidth = line * 3.15; ctx.beginPath(); ctx.moveTo(-w, 0.02); ctx.bezierCurveTo(-w * 0.8, -oh, w * 0.76, -oh, w, 0); ctx.stroke();
    ctx.lineWidth = line; ctx.beginPath(); ctx.moveTo(-w * 0.63, oh * 0.69); ctx.quadraticCurveTo(0, oh * 0.86, w * 0.6, oh * 0.68); ctx.stroke();
    ctx.restore();
  }

  drawMouth(ctx, x, y, s, tongue, line, ink) {
    const w = 0.31 + 0.05 * Math.max(0, s.smile), open = Math.max(s.jaw, tongue * 0.3);
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = ink; ctx.lineWidth = line * 1.65;
    if (open < 0.12) {
      ctx.beginPath(); ctx.moveTo(-w, -0.035 - s.smile * 0.025); ctx.quadraticCurveTo(0, 0.105, w, -0.035 - s.smile * 0.025); ctx.stroke();
      ctx.lineWidth = line; ctx.beginPath(); ctx.moveTo(-0.065, 0.14); ctx.quadraticCurveTo(0, 0.17, 0.065, 0.14); ctx.stroke();
    } else {
      const h = 0.07 + open * 0.25;
      path(ctx, [['moveTo', -w, -0.025], ['quadraticCurveTo', 0, 0.035, w, -0.025],
        ['bezierCurveTo', w * 0.88, h, -w * 0.88, h, -w, -0.025]]);
      ctx.fillStyle = '#5a2027'; ctx.fill(); ctx.stroke();
      ctx.save(); ctx.clip(); ctx.fillStyle = '#fff8e9'; ctx.fillRect(-w, -0.04, w * 2, 0.085); ctx.restore();
    }
    if (tongue > 0.05) {
      const top = 0.07 + open * 0.1, len = 0.12 + tongue * 0.22;
      path(ctx, [['moveTo', -0.13, top], ['bezierCurveTo', -0.145, top + len, 0.145, top + len, 0.13, top], ['quadraticCurveTo', 0, top + 0.045, -0.13, top]]);
      ctx.fillStyle = '#df7380'; ctx.fill(); ctx.stroke(); ctx.lineWidth = line * 0.8;
      ctx.beginPath(); ctx.moveTo(0, top + 0.04); ctx.lineTo(0, top + len * 0.62); ctx.stroke();
    }
    ctx.restore();
  }

  drawOutfit(ctx, line, ink, neckColor, yaw) {
    ctx.strokeStyle = ink; ctx.lineWidth = line * 2.1;
    // Orange robe is deliberately very wide to replace both real shoulders.
    path(ctx, [['moveTo', -2.25, 3.2], ['lineTo', -2.12, 1.55], ['bezierCurveTo', -1.92, 1.12, -1.25, 0.98, -0.55, 0.91],
      ['lineTo', 0.55, 0.91], ['bezierCurveTo', 1.25, 0.98, 1.92, 1.12, 2.12, 1.55], ['lineTo', 2.25, 3.2]]);
    ctx.fillStyle = '#c54f1b'; ctx.fill(); ctx.stroke();
    ctx.lineWidth = line * 1.2; ctx.strokeStyle = '#8f321a';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(side * 0.65, 1.5); ctx.quadraticCurveTo(side * 1.2, 2.05, side * 1.42, 3); ctx.stroke(); }
    path(ctx, [['moveTo', -0.34, 0.5], ['lineTo', -0.38, 1.28], ['lineTo', 0.38, 1.28], ['lineTo', 0.34, 0.5]]);
    ctx.fillStyle = neckColor; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = line * 1.6; ctx.stroke();
    // Two angular collar wings meet in a deep black-edged V.
    for (const side of [-1, 1]) {
      path(ctx, [['moveTo', side * 0.04, 1.54], ['lineTo', side * 0.36, 1.08], ['lineTo', side * 0.44, 0.72],
        ['quadraticCurveTo', side * 0.7, 0.92, side * 1.08, 1.08], ['quadraticCurveTo', side * 1.2, 1.26, side * 1.08, 1.4],
        ['quadraticCurveTo', side * 0.58, 1.5, side * 0.04, 1.54]]);
      ctx.fillStyle = side * yaw > 0.4 ? '#c18a2a' : '#e3b34d'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = line * 2.1; ctx.stroke();
      ctx.strokeStyle = '#a66d18'; ctx.lineWidth = line * 1.1; ctx.beginPath(); ctx.moveTo(side * 0.43, 0.81); ctx.quadraticCurveTo(side * 0.62, 1.08, side * 0.39, 1.36); ctx.stroke();
    }
  }
}
