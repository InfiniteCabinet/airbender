// Airbender Arrow pose coach — v1.8.0 — 2026-12-07
// Drawn IN the video during the guided pose test:
//  - the instruction, step number and countdown
//  - a wireframe of the face, coloured red -> yellow -> green by how close the pose is
//  - animated 3D arrows showing which way to move (turn, nod, tilt, lean, eyes)
// Measurements are relative to the first ("straight") pose, which doubles as calibration.
import { FaceLandmarker } from './vendor/vision_bundle.mjs';

const MESH = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
const OVAL = FaceLandmarker.FACE_LANDMARKS_FACE_OVAL;

// What each pose asks for. Values are measured by measure(); "+" yaw = towards the person's own left.
// Each check: [measure, target, kind]  kind 'ge' = at least, 'le' = at most.
export const TARGETS = {
  'straight': { checks: [['yaw', 0.12, 'abs'], ['pitch', 0.06, 'abs'], ['roll', 6, 'abs']] },
  'turn-left': { checks: [['yaw', 0.28, 'ge']], arrow: 'yaw+' },
  'turn-right': { checks: [['yaw', -0.28, 'le']], arrow: 'yaw-' },
  'far-left': { checks: [['yaw', 0.5, 'ge']], arrow: 'yaw+' },
  'far-right': { checks: [['yaw', -0.5, 'le']], arrow: 'yaw-' },
  'look-up': { checks: [['pitch', 0.07, 'ge']], arrow: 'pitch+' },
  'look-down': { checks: [['pitch', -0.07, 'le']], arrow: 'pitch-' },
  'tilt-left': { checks: [['roll', 12, 'ge']], arrow: 'roll+' },
  'tilt-right': { checks: [['roll', -12, 'le']], arrow: 'roll-' },
  'eyes-closed': { checks: [['blink', 0.5, 'ge']], arrow: 'eyes-closed' },
  'wink': { checks: [['wink', 0.35, 'ge']], arrow: 'wink' },
  'eyes-side': { checks: [['gaze', 0.45, 'ge'], ['yaw', 0.15, 'abs']], arrow: 'gaze' },
  'brows-up': { checks: [['brows', 0.45, 'ge']], arrow: 'brows' },
  'mouth-open': { checks: [['jaw', 0.4, 'ge']], arrow: 'jaw' },
  'smile': { checks: [['smile', 0.55, 'ge']], arrow: 'smile' },
  'tongue': { checks: [['jaw', 0.15, 'ge']], arrow: 'jaw' },
  'talk': { checks: [['talk', 0.12, 'ge']], arrow: 'jaw' },
  'lean-back': { checks: [['scale', 0.82, 'le']], arrow: 'back' },
  'lean-in': { checks: [['scale', 1.25, 'ge']], arrow: 'in' },
  'hand': { checks: [] },
  'step-away': { checks: [], noFace: true },
};

const P = (l, i, W, H) => [l[i].x * W, l[i].y * H, l[i].z * W];

// Pose numbers from landmarks + blendshapes. yaw ~ sin(turn), pitch ~ nose height change, roll in degrees.
export function measure(lms, blend, W, H) {
  const rc = P(lms, 234, W, H), lc = P(lms, 454, W, H), nose = P(lms, 1, W, H);
  const re = P(lms, 33, W, H), le = P(lms, 263, W, H), chin = P(lms, 152, W, H), top = P(lms, 10, W, H);
  const half = Math.hypot(lc[0] - rc[0], lc[1] - rc[1]) / 2 || 1;
  const mid = [(lc[0] + rc[0]) / 2, (lc[1] + rc[1]) / 2];
  const ex = [(lc[0] - rc[0]) / (2 * half), (lc[1] - rc[1]) / (2 * half)]; // across the face
  const yaw = ((nose[0] - mid[0]) * ex[0] + (nose[1] - mid[1]) * ex[1]) / half;
  const eyeY = (re[1] + le[1]) / 2, len = Math.hypot(chin[0] - top[0], chin[1] - top[1]) || 1;
  const pitch = -((nose[1] - eyeY) / len); // larger = chin up
  const roll = (Math.atan2(le[1] - re[1], le[0] - re[0]) * 180) / Math.PI;
  const scale = len / H;
  const b = blend || {}, g = (k) => b[k] || 0;
  const blinkL = g('eyeBlinkLeft'), blinkR = g('eyeBlinkRight');
  return {
    yaw, pitch, roll, scale,
    blink: Math.min(blinkL, blinkR), wink: Math.abs(blinkL - blinkR),
    gaze: Math.max(g('eyeLookOutLeft') + g('eyeLookInRight'), g('eyeLookOutRight') + g('eyeLookInLeft')) / 2,
    brows: Math.max(g('browInnerUp'), (g('browOuterUpLeft') + g('browOuterUpRight')) / 2),
    jaw: g('jawOpen'), smile: (g('mouthSmileLeft') + g('mouthSmileRight')) / 2,
  };
}

export class Coach {
  constructor() { this.step = null; this.base = null; this.calib = []; this.jaws = []; this.score = 0; this.flash = 0; }

  // server 'poses' event
  onEvent(d) {
    if (d.starting) { this.base = null; this.calib = []; this.step = { starting: true, total: d.total }; return; }
    if (d.done || d.stopped) { this.step = d.done ? { done: true, n: d.n, until: performance.now() + 6000 } : null; return; }
    if (d.step) { if (this.step?.id !== d.id) this.jaws = []; this.step = d; }
  }
  get active() { return !!this.step && (!this.step.until || performance.now() < this.step.until); }

  // value relative to calibration
  rel(m) {
    if (!m) return null;
    const b = this.base || { yaw: 0, pitch: -0.17, roll: 0, scale: m.scale }; // before calibration: typical straight-on numbers
    return { ...m, yaw: m.yaw - b.yaw, pitch: m.pitch - b.pitch, roll: m.roll - b.roll, scale: m.scale / b.scale };
  }

  // 0..1 closeness to the pose
  grade(id, m) {
    const T = TARGETS[id];
    if (!T) return 1;
    if (T.noFace) return m ? 0 : 1;
    if (!m) return 0;
    if (!T.checks.length) return 1;
    let s = 1;
    for (const [k, target, kind] of T.checks) {
      const v = m[k];
      let c;
      if (kind === 'abs') c = 1 - Math.max(0, Math.abs(v) - target) / (target * 2);
      else if (kind === 'ge') c = target > 1 ? (v - 1) / (target - 1) : v / target; // scale targets are ratios around 1
      else c = target < 1 && target > 0 ? (1 - v) / (1 - target) : v / target;
      s = Math.min(s, Math.max(0, Math.min(1, c)));
    }
    return s;
  }

  draw(ctx, lms, blend, W, H, mirror) {
    const st = this.step;
    if (!this.active) return;
    const t = performance.now();
    let m = lms ? measure(lms, blend, W, H) : null;
    if (m && st.id === 'straight') { this.calib.push(m); if (this.calib.length > 90) this.calib.shift(); this.base = avg(this.calib); }
    if (m && st.id === 'talk') { this.jaws.push(m.jaw); if (this.jaws.length > 45) this.jaws.shift(); }
    const r = this.rel(m);
    if (r) r.talk = this.jaws.length > 5 ? std(this.jaws) : 0;
    const score = st.id ? this.grade(st.id, r) : 0;
    this.score += (score - this.score) * 0.25;
    const col = gradeColor(this.score);

    if (lms) drawMesh(ctx, lms, W, H, col);
    const T = TARGETS[st.id];
    if (lms && T?.arrow && this.score < 0.98) drawArrow3d(ctx, lms, W, H, T.arrow, t, col);
    drawPanel(ctx, W, H, st, this.score, col, mirror, !lms && !T?.noFace);
  }
}

function avg(list) {
  const o = {};
  for (const k of ['yaw', 'pitch', 'roll', 'scale']) o[k] = list.reduce((a, m) => a + m[k], 0) / list.length;
  return o;
}
function std(a) { const mu = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - mu) ** 2, 0) / a.length); }

// red (0) -> yellow (0.5) -> green (1)
export function gradeColor(s) {
  const h = 120 * Math.max(0, Math.min(1, s));
  return `hsl(${h.toFixed(0)} 95% 52%)`;
}

function drawMesh(ctx, lms, W, H, col) {
  ctx.save();
  ctx.lineWidth = Math.max(1, W / 1400);
  ctx.strokeStyle = col; ctx.globalAlpha = 0.55;
  ctx.beginPath();
  for (const { start, end } of MESH) {
    ctx.moveTo(lms[start].x * W, lms[start].y * H); ctx.lineTo(lms[end].x * W, lms[end].y * H);
  }
  ctx.stroke();
  ctx.globalAlpha = 1; ctx.lineWidth = Math.max(2, W / 500);
  ctx.beginPath();
  for (const { start, end } of OVAL) { ctx.moveTo(lms[start].x * W, lms[start].y * H); ctx.lineTo(lms[end].x * W, lms[end].y * H); }
  ctx.stroke();
  ctx.restore();
}

// ---- 3D arrows -------------------------------------------------------------------------------------
// Head frame from landmarks: origin at the head centre, x across (to the person's left), y down, z away.
function headFrame(lms, W, H) {
  const rc = P(lms, 234, W, H), lc = P(lms, 454, W, H), top = P(lms, 10, W, H), chin = P(lms, 152, W, H), nose = P(lms, 1, W, H);
  const o = [(rc[0] + lc[0]) / 2, (top[1] + chin[1]) / 2 * 0.5 + (rc[1] + lc[1]) / 4, (rc[2] + lc[2]) / 2];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const x = nrm(sub(lc, rc));
  let y = nrm(sub(chin, top));
  const z = nrm(cross(x, y));
  y = cross(z, x);
  const r = Math.hypot(lc[0] - rc[0], lc[1] - rc[1]) / 2;
  return { o, x, y, z, r, nose };
}
const F = 2.2; // perspective strength (in head radii)
function project(fr, p) { // p in head units -> screen [x, y, depth]
  const w = [0, 1, 2].map((i) => fr.o[i] + (fr.x[i] * p[0] + fr.y[i] * p[1] + fr.z[i] * p[2]) * fr.r);
  const d = (w[2] - fr.o[2]) / fr.r; // + = further from the camera
  const k = F / (F + d * 0.6);
  return [fr.o[0] + (w[0] - fr.o[0]) * k, fr.o[1] + (w[1] - fr.o[1]) * k, d];
}

// path in head units for each arrow kind; t animates
function arrowPath(kind) {
  const pts = [];
  const arc = (fn, a0, a1, n = 28) => { for (let i = 0; i <= n; i++) pts.push(fn(a0 + ((a1 - a0) * i) / n)); };
  const R = 1.6, Y = -0.85; // ring around the forehead so it never covers the eyes
  switch (kind) {
    case 'yaw+': arc((a) => [Math.sin(a) * R, Y, -Math.cos(a) * R], -0.5, 1.3); break; // around the front, to their left
    case 'yaw-': arc((a) => [Math.sin(a) * R, Y, -Math.cos(a) * R], 0.5, -1.3); break;
    case 'pitch+': arc((a) => [R * 0.95, -Math.sin(a) * R, -Math.cos(a) * R], -0.1, 1.1); break; // over the side, upwards
    case 'pitch-': arc((a) => [R * 0.95, -Math.sin(a) * R, -Math.cos(a) * R], 0.1, -1.1); break;
    case 'roll+': arc((a) => [Math.sin(a) * R, -Math.cos(a) * R, -0.3], -0.35, 1.05); break; // over the top, to their left shoulder
    case 'roll-': arc((a) => [Math.sin(a) * R, -Math.cos(a) * R, -0.3], 0.35, -1.05); break;
    case 'in': for (let i = 0; i <= 12; i++) pts.push([1.25, 0.25, 0.6 - i * 0.18]); break; // towards the camera
    case 'back': for (let i = 0; i <= 12; i++) pts.push([1.25, 0.25, -1.6 + i * 0.18]); break; // away from the camera
    default: return null;
  }
  return pts;
}

function drawArrow3d(ctx, lms, W, H, kind, t, col) {
  const fr = headFrame(lms, W, H);
  if (['eyes-closed', 'wink', 'gaze', 'brows', 'jaw', 'smile'].includes(kind)) return drawFeatureArrows(ctx, lms, W, H, kind, t, fr);
  if (kind === 'in' || kind === 'back') return drawLean(ctx, lms, W, H, kind === 'in' ? 1.35 : 0.72, t, fr);
  const path = arrowPath(kind);
  if (!path) return;
  // grow along the path over 1.4 s, then restart
  const phase = ((t / 1400) % 1);
  const n = Math.max(3, Math.round(path.length * (0.35 + 0.65 * ease(phase))));
  const pts = path.slice(0, n).map((p) => project(fr, p));
  ribbon(ctx, pts, fr.r * 0.24, '#58b7ff', col);
}
const ease = (x) => 1 - (1 - x) ** 3;

// a thick shaded band with an arrowhead; far parts drawn darker
function ribbon(ctx, pts, width, fill, edge) {
  if (pts.length < 2) return;
  const L = [], Rt = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const k = F / (F + pts[i][2] * 0.6), w = (width * k) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]); Rt.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  const end = pts[pts.length - 1], prev = pts[Math.max(0, pts.length - 4)];
  let dx = end[0] - prev[0], dy = end[1] - prev[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  const k = F / (F + end[2] * 0.6), hw = width * 1.25 * k, hl = width * 1.9 * k;
  ctx.save();
  ctx.lineJoin = 'round';
  // shaft as quads so the far part can be darker (gives the depth cue)
  for (let i = 0; i < pts.length - 1; i++) {
    const shade = Math.max(0.45, Math.min(1, 1 - pts[i][2] * 0.35));
    ctx.fillStyle = shadeHex(fill, shade);
    ctx.beginPath(); ctx.moveTo(...L[i]); ctx.lineTo(...L[i + 1]); ctx.lineTo(...Rt[i + 1]); ctx.lineTo(...Rt[i]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(end[0] + dx * hl, end[1] + dy * hl);
  ctx.lineTo(end[0] - dy * hw, end[1] + dx * hw); ctx.lineTo(end[0] + dy * hw, end[1] - dx * hw); ctx.closePath();
  ctx.fillStyle = shadeHex(fill, Math.max(0.5, 1 - end[2] * 0.35)); ctx.fill();
  // outline the whole arrow in the grade colour
  ctx.lineWidth = Math.max(2, width * 0.12); ctx.strokeStyle = edge;
  ctx.beginPath(); ctx.moveTo(...L[0]); for (const p of L) ctx.lineTo(...p);
  ctx.lineTo(end[0] - dy * hw, end[1] + dx * hw); ctx.lineTo(end[0] + dx * hl, end[1] + dy * hl); ctx.lineTo(end[0] + dy * hw, end[1] - dx * hw);
  for (let i = Rt.length - 1; i >= 0; i--) ctx.lineTo(...Rt[i]);
  ctx.closePath(); ctx.stroke();
  ctx.restore();
}
function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${((n >> 16) & 255) * f | 0},${((n >> 8) & 255) * f | 0},${(n & 255) * f | 0})`;
}

// lean in / back: a dashed outline where the face should end up, arrows from the face to it
function drawLean(ctx, lms, W, H, k, t, fr) {
  const c = [fr.o[0], fr.o[1]];
  const pts = OVAL.map(({ start }) => [lms[start].x * W, lms[start].y * H]);
  const ghost = pts.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);
  ctx.save();
  ctx.setLineDash([fr.r * 0.12, fr.r * 0.08]); ctx.lineDashOffset = -t / 30;
  ctx.lineWidth = Math.max(2, fr.r * 0.04); ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ghost.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.stroke();
  ctx.restore();
  const grow = 0.35 + 0.65 * ease((t / 1400) % 1);
  for (const a of [-2.4, -0.75, 0.75, 2.4]) { // four diagonals
    const d = [Math.sin(a), -Math.cos(a)];
    const from = edgeAlong(pts, c, d), to = edgeAlong(ghost, c, d);
    const end = [from[0] + (to[0] - from[0]) * grow, from[1] + (to[1] - from[1]) * grow];
    const seg = []; for (let i = 0; i <= 8; i++) seg.push([from[0] + (end[0] - from[0]) * i / 8, from[1] + (end[1] - from[1]) * i / 8, 0]);
    ribbon(ctx, seg, fr.r * 0.16, '#58b7ff', '#ffffff');
  }
}
// the outline point furthest along direction d from c
function edgeAlong(pts, c, d) {
  let best = pts[0], bv = -1e9;
  for (const p of pts) { const v = (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1] - Math.abs((p[0] - c[0]) * d[1] - (p[1] - c[1]) * d[0]) * 2; if (v > bv) { bv = v; best = p; } }
  return best;
}

// small arrows on the face for eyes / brows / mouth
function drawFeatureArrows(ctx, lms, W, H, kind, t, fr) {
  const at = (i) => [lms[i].x * W, lms[i].y * H, 0];
  const bob = 0.5 + 0.5 * Math.sin(t / 180);
  const u = fr.r, down = [fr.y[0], fr.y[1]], across = [fr.x[0], fr.x[1]];
  const seg = (p, dir, len) => {
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push([p[0] + dir[0] * len * (i / 8), p[1] + dir[1] * len * (i / 8), 0]);
    ribbon(ctx, pts, u * 0.14, '#58b7ff', '#ffffff');
  };
  const off = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s];
  const neg = (d) => [-d[0], -d[1]];
  if (kind === 'eyes-closed' || kind === 'wink') {
    const eyes = kind === 'wink' ? [159] : [159, 386]; // upper lids; wink = the person's left eye (image right when not mirrored)
    for (const i of (kind === 'wink' ? [386] : eyes)) seg(off(at(i), neg(down), u * (0.45 + 0.1 * bob)), down, u * 0.32);
  } else if (kind === 'gaze') {
    for (const i of [468, 473]) seg(off(at(i), neg(across), u * 0.05), across, u * (0.3 + 0.1 * bob));
  } else if (kind === 'brows') {
    for (const i of [105, 334]) seg(off(at(i), down, u * 0.05), neg(down), u * (0.3 + 0.1 * bob));
  } else if (kind === 'jaw') {
    seg(off(at(17), down, u * 0.08), down, u * (0.35 + 0.1 * bob));
  } else if (kind === 'smile') {
    seg(off(at(61), neg(across), u * 0.05), [-across[0] - down[0] * 0.7, -across[1] - down[1] * 0.7], u * 0.3);
    seg(off(at(291), across, u * 0.05), [across[0] - down[0] * 0.7, across[1] - down[1] * 0.7], u * 0.3);
  }
}

// ---- text panel ------------------------------------------------------------------------------------
function drawPanel(ctx, W, H, st, score, col, mirror, lost) {
  ctx.save();
  if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); } // the picture is shown mirrored: keep text readable
  const pad = Math.round(H * 0.025), fs = Math.round(H * 0.042);
  let title, body;
  if (st.starting) { title = `Pose test: ${st.total} poses, about 2 minutes`; body = 'Get ready. Sit where you normally sit.'; }
  else if (st.done) { title = 'Pose test done. Thank you!'; body = `${st.n} pictures saved for testing.`; }
  else { title = `Pose ${st.step} of ${st.total}`; body = st.text + (lost ? '  (Face not found: come back into view.)' : ''); }
  ctx.font = `600 ${fs}px "Segoe UI", system-ui, sans-serif`;
  const lines = wrap(ctx, body, W - pad * 6);
  const boxH = pad * 2 + fs * 1.25 * (lines.length + 1) + (st.step ? fs * 0.9 : 0);
  ctx.fillStyle = 'rgba(8,14,24,0.72)';
  roundRect(ctx, pad, pad, W - pad * 2, boxH, pad);
  ctx.fill();
  ctx.fillStyle = '#9fd6ff'; ctx.textBaseline = 'top';
  ctx.fillText(title, pad * 2, pad * 1.6);
  ctx.fillStyle = '#ffffff';
  lines.forEach((ln, i) => ctx.fillText(ln, pad * 2, pad * 1.6 + fs * 1.25 * (i + 1)));
  if (st.step) {
    // countdown on the right, closeness bar under the text
    const big = Math.round(fs * 2.2);
    ctx.font = `700 ${big}px "Segoe UI", system-ui, sans-serif`; ctx.textAlign = 'right';
    ctx.fillStyle = st.left > 0 ? '#ffffff' : '#7dff8a';
    ctx.fillText(st.left > 0 ? String(st.left) : '📸', W - pad * 2, pad * 1.4);
    ctx.textAlign = 'left';
    const y = pad * 1.6 + fs * 1.25 * (lines.length + 1) + fs * 0.15, bw = Math.min(W * 0.4, W - pad * 6);
    ctx.fillStyle = 'rgba(255,255,255,0.2)'; roundRect(ctx, pad * 2, y, bw, fs * 0.45, fs * 0.22); ctx.fill();
    ctx.fillStyle = col; roundRect(ctx, pad * 2, y, Math.max(fs * 0.45, bw * score), fs * 0.45, fs * 0.22); ctx.fill();
    ctx.font = `600 ${Math.round(fs * 0.6)}px "Segoe UI", system-ui, sans-serif`; ctx.fillStyle = col;
    ctx.fillText(score > 0.97 ? 'Hold it there' : score > 0.5 ? 'Nearly' : 'Follow the arrow', pad * 2 + bw + pad, y - fs * 0.05);
  }
  ctx.restore();
}
function wrap(ctx, text, maxW) {
  const words = text.split(' '), out = [];
  let ln = '';
  for (const w of words) { const t = ln ? ln + ' ' + w : w; if (ctx.measureText(t).width > maxW && ln) { out.push(ln); ln = w; } else ln = t; }
  if (ln) out.push(ln);
  return out;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
