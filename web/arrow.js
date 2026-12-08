// Airbender Arrow for OBS — v1.0.0 — 2026-12-07
// Opens the webcam, tracks the face with MediaPipe Face Landmarker and paints a
// blue arrow that runs from the back of the head, over the scalp and down the
// forehead to a point between the brows.
//
// URL options (all optional):
//   cam=c922        pick the camera whose name contains this text
//   w=1920&h=1080   camera resolution to ask for
//   mirror=1        flip the picture horizontally
//   color=58b7ff    arrow colour (hex, no #)
//   opacity=0.92    arrow opacity 0..1
//   glow=1          glow strength (0 = none)
//   width=1         arrow thickness multiplier
//   smooth=1        jitter smoothing multiplier (higher = steadier, laggier)
//   debug=1         show fps and tracking points
//   src=file.mp4    use a video file instead of the webcam (testing)
import { FilesetResolver, FaceLandmarker } from './vendor/vision_bundle.mjs';

const q = new URLSearchParams(location.search);
const opt = {
  cam: (q.get('cam') || '').toLowerCase(),
  w: +q.get('w') || 1920,
  h: +q.get('h') || 1080,
  mirror: q.get('mirror') === '1',
  color: '#' + (q.get('color') || '58b7ff').replace(/[^0-9a-f]/gi, ''),
  opacity: q.has('opacity') ? +q.get('opacity') : 0.92,
  glow: q.has('glow') ? +q.get('glow') : 1,
  width: +q.get('width') || 1,
  smooth: q.has('smooth') ? +q.get('smooth') : 1,
  debug: q.get('debug') === '1',
  src: q.get('src'),
};

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const debugEl = document.getElementById('debug');

function setStatus(text) {
  statusEl.textContent = text;
  statusEl.classList.toggle('hidden', !text);
}

// ---------- tiny vector helpers (3D, pixel units) ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => add(a, mul(sub(b, a), t));

// ---------- One Euro filter per landmark coordinate (kills jitter, keeps fast moves sharp) ----------
class OneEuro {
  constructor(minCutoff, beta) { this.minCutoff = minCutoff; this.beta = beta; this.x = null; this.dx = 0; this.t = 0; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(v, t) {
    if (this.x === null) { this.x = v; this.t = t; return v; }
    const dt = Math.max((t - this.t) / 1000, 1e-3); this.t = t;
    const dv = (v - this.x) / dt;
    this.dx += OneEuro.alpha(1, dt) * (dv - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (v - this.x);
    return this.x;
  }
}

// Landmarks used (MediaPipe 468-point face mesh)
const IDX = { top: 10, midForehead: 151, glabella: 9, glabellaLow: 8, noseBridge: 168, left: 234, right: 454, chin: 152 };
const filters = {};
function smoothed(lms, W, H, t) {
  const out = {};
  const minCutoff = 1.2 / Math.max(opt.smooth, 0.05), beta = 0.02 / Math.max(opt.smooth, 0.05);
  for (const [k, i] of Object.entries(IDX)) {
    const p = lms[i];
    const raw = [p.x * W, p.y * H, p.z * W];
    filters[k] ??= raw.map(() => new OneEuro(minCutoff, beta));
    out[k] = raw.map((v, j) => filters[k][j].filter(v, t));
  }
  return out;
}
function resetFilters() { for (const k of Object.keys(filters)) delete filters[k]; }

// ---------- arrow geometry ----------
// Returns { outline: [[x,y],...], w } in canvas pixels, or null.
function buildArrow(P) {
  const w = len(sub(P.right, P.left));
  if (w < 20) return null;
  const r = norm(sub(P.right, P.left));                 // across the face
  const upRaw = sub(P.top, P.chin);
  let u = norm(sub(upRaw, mul(r, dot(upRaw, r))));      // up the face
  let f = norm(cross(r, u));                            // out of the face
  if (f[2] > 0) f = mul(f, -1);                         // MediaPipe: smaller z = toward camera

  const hw = 0.055 * w * opt.width;                      // shaft half width
  const headHalf = 0.21 * w * opt.width;                // arrowhead half width at its base
  const sideCurve = (s) => mul(f, -(s * s) / (2 * 0.62 * w)); // forehead curves back at the sides

  // Scalp: circle in the face's mid-plane, passing through the hairline point.
  const R = 0.75 * w, phi0 = (30 * Math.PI) / 180;
  const C = sub(P.top, mul(add(mul(f, Math.cos(phi0)), mul(u, Math.sin(phi0))), R));
  const scalp = [];
  for (let deg = 200; deg >= 30; deg -= 4) {
    const th = (deg * Math.PI) / 180;
    const n = add(mul(f, Math.cos(th)), mul(u, Math.sin(th)));
    scalp.push({ p: add(C, mul(n, R)), facing: -n[2] });
  }
  // Drop the part on the far side of the head (facing away from the camera).
  let first = scalp.findIndex((s) => s.facing > -0.05);
  if (first < 0) first = scalp.length - 1;
  const spine = scalp.slice(first).map((s) => s.p);

  // Forehead, following the real mesh points.
  const tip = lerp(P.glabella, P.noseBridge, 0.3);
  const base = lerp(tip, P.top, 0.55);
  spine.push(lerp(P.top, P.midForehead, 0.5), P.midForehead);
  // keep only forehead points that are above the arrowhead base
  const baseAlong = dot(sub(base, tip), u);
  const shaft = spine.filter((p) => dot(sub(p, tip), u) > baseAlong + 0.01 * w || dot(sub(p, tip), f) < -0.05 * w);
  shaft.push(base);

  const left = shaft.map((p) => add(add(p, mul(r, -hw)), sideCurve(hw)));
  const right = shaft.map((p) => add(add(p, mul(r, hw)), sideCurve(hw)));
  const cornerL = add(add(base, mul(r, -headHalf)), sideCurve(headHalf));
  const cornerR = add(add(base, mul(r, headHalf)), sideCurve(headHalf));
  const outline3 = [...left, cornerL, tip, cornerR, ...right.reverse()];
  return { outline: outline3.map((p) => [p[0], p[1]]), w };
}

function drawArrow(a) {
  ctx.save();
  if (opt.mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  ctx.beginPath();
  a.outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.globalAlpha = opt.opacity;
  if (opt.glow > 0) { ctx.shadowColor = opt.color; ctx.shadowBlur = 0.05 * a.w * opt.glow; }
  ctx.fillStyle = opt.color;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = Math.min(1, opt.opacity * 0.6);
  ctx.lineWidth = Math.max(1, 0.006 * a.w);
  ctx.strokeStyle = '#1d5fa8';
  ctx.stroke();
  ctx.restore();
}

function drawDebug(lms, fps) {
  ctx.save();
  if (opt.mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  ctx.fillStyle = '#0f0';
  for (const i of Object.values(IDX)) { const p = lms[i]; ctx.fillRect(p.x * canvas.width - 3, p.y * canvas.height - 3, 6, 6); }
  ctx.restore();
  debugEl.textContent = `${fps.toFixed(0)} fps · ${canvas.width}x${canvas.height}`;
}

// ---------- startup ----------
async function openCamera() {
  if (opt.src) {
    video.src = opt.src; video.loop = true;
    await video.play();
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('OBS is not allowing camera access.\nStart OBS with --enable-media-stream\nand load this page from http://127.0.0.1:10877');
  }
  const want = { width: { ideal: opt.w }, height: { ideal: opt.h }, frameRate: { ideal: 30 } };
  let stream = await navigator.mediaDevices.getUserMedia({ video: want, audio: false });
  // Labels are only readable after permission; now pick the right camera.
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const current = stream.getVideoTracks()[0].getSettings().deviceId;
  const pick = (opt.cam && cams.find((c) => c.label.toLowerCase().includes(opt.cam)))
    || (!opt.cam && cams.find((c) => !/virtual|obs/i.test(c.label)));
  if (pick && pick.deviceId !== current) {
    stream.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { ...want, deviceId: { exact: pick.deviceId } }, audio: false });
  }
  video.srcObject = stream;
  await video.play();
}

async function makeLandmarker() {
  const files = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', location.href).href);
  const base = { modelAssetPath: new URL('./vendor/face_landmarker.task', location.href).href };
  const o = { runningMode: 'VIDEO', numFaces: 1, minFaceDetectionConfidence: 0.5, minTrackingConfidence: 0.5 };
  try { return await FaceLandmarker.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'GPU' } }); }
  catch (e) { console.warn('GPU delegate failed, using CPU', e); return await FaceLandmarker.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'CPU' } }); }
}

let lastFace = 0, frames = 0, fpsT = performance.now(), fps = 0, lastVideoTime = -1;
window.__arrow = { frames: 0, faces: 0, lastOutline: null }; // read by the test harness

function loop(landmarker) {
  const tick = (now) => {
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
      }
      ctx.save();
      if (opt.mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      const t = performance.now();
      const res = landmarker.detectForVideo(video, t);
      const lms = res.faceLandmarks?.[0];
      window.__arrow.frames++;
      if (lms) {
        if (t - lastFace > 500) resetFilters(); // face came back: don't glide from the old spot
        lastFace = t;
        const a = buildArrow(smoothed(lms, canvas.width, canvas.height, t));
        if (a) { drawArrow(a); window.__arrow.faces++; window.__arrow.lastOutline = a.outline; }
        if (opt.debug) drawDebug(lms, fps);
      } else if (opt.debug) debugEl.textContent = `${fps.toFixed(0)} fps · no face`;

      frames++;
      if (t - fpsT > 1000) { fps = (frames * 1000) / (t - fpsT); frames = 0; fpsT = t; }
    }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
  };
  tick(performance.now());
}

(async () => {
  try {
    setStatus('Loading…');
    const [landmarker] = await Promise.all([makeLandmarker(), openCamera()]);
    setStatus('');
    loop(landmarker);
  } catch (e) {
    console.error(e);
    let msg = e?.message || String(e);
    if (e?.name === 'NotReadableError') msg = 'The camera is busy.\nHide or remove the other webcam source in OBS\n(this page opens the camera itself).';
    if (e?.name === 'NotAllowedError') msg = 'Camera permission was refused.\nStart OBS with --enable-media-stream.';
    setStatus('Airbender Arrow could not start:\n' + msg);
    window.__arrow.error = msg;
  }
})();
