// Airbender Arrow for OBS — v1.9.0 — 2026-12-08
// Opens the webcam, tracks the face with MediaPipe Face Landmarker and paints a
// blue arrow that runs from the back of the head, over the scalp and down the
// forehead to a point between the brows.
//
// URL options (all optional):
//   cam=c922        pick the camera whose name contains this text
//   w=1920&h=1080   camera resolution to ask for
// Look and position (colour, width, lift, ...) come live from the controller via the
// server (/api/settings + /api/events), shared with the standalone app.
//   debug=1         show fps and tracking points
//   src=file.mp4    use a video file instead of the webcam (testing)
import { FilesetResolver, FaceLandmarker, ImageSegmenter } from './vendor/vision_bundle.mjs';
import { Bald } from './bald.js';
import { Anime } from './anime.js';
import { Coach } from './coach.js';
import { Tongue } from './tongue.js';
import { Fx } from './fx.js';
const coach = (window.__coach = new Coach()); // guided pose test: instructions, wireframe and 3D arrows drawn in the video
const anime = new Anime();
const tongue = new Tongue();
// 2D face: ours (anime.js) or one drawn by another AI (models2d/<name>.js)
let anime2d = anime, anime2dModel = 'ours';
function pick2d(name) {
  if (name === anime2dModel) return;
  anime2dModel = name;
  if (name === 'ours') { anime2d = anime; return; }
  import(`./models2d/${name}.js`).then((m) => { if (anime2dModel === name) anime2d = new m.Anime(); }).catch((e) => { console.error('2D face failed', name, e); anime2d = anime; });
}
let face3d = null, face3dLoading = null, face3dModel = null, lastBlend = null, lastMatrix = null; // 3D face loads the first time it is picked

const q = new URLSearchParams(location.search);
const opt = {
  cam: (q.get('cam') || '').toLowerCase(),
  w: +q.get('w') || 1920,
  h: +q.get('h') || 1080,
  debug: q.get('debug') === '1',
  src: q.get('src'),
  bridge: q.get('bridge'), // ws port of the standalone app: finished frames are sent there
};

let visionFiles = null, bald = null, baldReady = null; // bald effect loads the first time it is switched on
// Live look/position settings. Filled from the server before anything is drawn.
const S = { lift: 0, shift: 0, tilt: 0, width: 1, head: 1, headLength: 1, tail: 1, opacity: 0.92, glow: 1, smooth: 1, color: '#58b7ff', outline: true, mirror: false,
  bald: false, baldFill: 1, domeSize: 1, skinBrightness: 0, skinWarmth: 0, shine: 0.5, arrow: true, skinPick: false, skinColor: '#c8a090',
  face3d: false, anime: false, animeSize: 1, animeLine: 1, animeHair: 'spiky', hairColor: '#3b2a26', eyeColor: '#3f7fd8', eyeAuto: true,
  caption: false, captionText: '', captionX: 0.5, captionY: 0.93, captionSize: 1, captionColor: '#ffffff' };
function applySettings(next) {
  const smoothChanged = next.smooth !== S.smooth;
  if (next.wazzupAt && next.wazzupAt !== S.wazzupAt && Math.abs(Date.now() - next.wazzupAt) < 8000) fx.wazzup(performance.now()); // WAZZZUP! button
  Object.assign(S, next);
  canvas.style.transform = S.mirror ? 'scaleX(-1)' : ''; // mirror the whole picture
  glCanvas.style.transform = fx.c.style.transform = canvas.style.transform;
  glCanvas.style.display = S.face3d ? 'block' : 'none';
  // 3D model: ours (face3d.js) or one built by another AI (models/<name>.js); a new pick swaps the model
  const want = S.face3d ? S.model3d || 'ours' : null;
  if (want && want !== face3dModel) {
    face3dModel = want; face3d?.renderer?.dispose?.(); face3d = null;
    face3dLoading = import(want === 'ours' ? './face3d.js' : `./models/${want}.js`).then((m) => { if (face3dModel === want) face3d = new m.Face3D(glCanvas); }).catch((e) => console.error('3D face failed', want, e));
  }
  if (S.bald && !baldReady && visionFiles) { baldReady = Bald.create(visionFiles).then((b) => (bald = b)).catch((e) => console.error('bald effect failed', e)); }
  pick2d(S.model2d || 'ours');
  if (smoothChanged) resetFilters();
}
async function loadSettings() {
  try {
    const r = await fetch('/api/settings', { cache: 'no-store' });
    applySettings((await r.json()).settings);
    // live updates from the controller (EventSource reconnects by itself)
    const es = new EventSource('/api/events?role=viewer');
    es.addEventListener('settings', (e) => applySettings(JSON.parse(e.data)));
    es.addEventListener('reload', () => location.reload()); // new version of the page
    es.addEventListener('snapshot-request', sendSnapshot);   // controller's skin-colour picker
    es.addEventListener('poses', (e) => coach.onEvent(JSON.parse(e.data)));
  } catch (e) { console.warn('settings server not reachable, using defaults', e); }
}

// Upload the plain camera frame (no effects) for the controller's skin-colour picker.
function sendSnapshot() {
  if (!video.videoWidth) return;
  const c = Object.assign(document.createElement('canvas'), { width: video.videoWidth, height: video.videoHeight });
  c.getContext('2d').drawImage(video, 0, 0);
  c.toBlob((b) => b && fetch('/api/snapshot', { method: 'POST', body: b }), 'image/jpeg', 0.9);
}

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
const glCanvas = document.getElementById('gl');
const fx = (window.__fx = new Fx(document.getElementById('fx'))); // glow / wind / air blast, above every scene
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
  const minCutoff = 1.2 / Math.max(S.smooth, 0.05), beta = 0.02 / Math.max(S.smooth, 0.05);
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
  let r = norm(sub(P.right, P.left));                   // across the face
  const upRaw = sub(P.top, P.chin);
  let u = norm(sub(upRaw, mul(r, dot(upRaw, r))));      // up the face
  let f = norm(cross(r, u));                            // out of the face
  if (f[2] > 0) f = mul(f, -1);                         // MediaPipe: smaller z = toward camera
  if (S.tilt) {                                         // extra rotation in the face plane
    const a = (S.tilt * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    [r, u] = [add(mul(r, c), mul(u, s)), add(mul(u, c), mul(r, -s))];
  }

  const headHalf = 0.36 * w * S.head;                // arrowhead half width at its base
  const hw = Math.min(0.11 * w * S.width, 0.8 * headHalf); // shaft half width: never wider than the head
  const sideCurve = (s) => mul(f, -(s * s) / (2 * 0.62 * w)); // forehead curves back at the sides

  // Scalp: circle in the face's mid-plane, passing through the hairline point.
  const R = 0.75 * w, phi0 = (30 * Math.PI) / 180;
  const C = sub(P.top, mul(add(mul(f, Math.cos(phi0)), mul(u, Math.sin(phi0))), R));
  const scalp = [];
  for (let deg = 30 + 170 * S.tail; deg >= 30; deg -= 4) {
    const th = (deg * Math.PI) / 180;
    const n = add(mul(f, Math.cos(th)), mul(u, Math.sin(th)));
    scalp.push({ p: add(C, mul(n, R)), facing: -n[2] });
  }
  // Drop the part on the far side of the head (facing away from the camera).
  let first = scalp.findIndex((s) => s.facing > -0.05);
  if (first < 0) first = scalp.length - 1;
  const spine = scalp.slice(first).map((s) => s.p);

  // Forehead, following the real mesh points.
  const fh = sub(P.top, P.glabella);                     // forehead, brows to hairline
  const tip = add(P.glabella, mul(fh, 0.3 + S.lift));
  const base = add(tip, mul(fh, 0.55 * S.headLength));
  spine.push(lerp(P.top, P.midForehead, 0.5), P.midForehead);
  // keep only forehead points that are above the arrowhead base
  const baseAlong = dot(sub(base, tip), u);
  const kept = spine.filter((p) => dot(sub(p, tip), u) > baseAlong + 0.01 * w || dot(sub(p, tip), f) < -0.05 * w);
  // The shaft must stop at the arrowhead base ON SCREEN. A point that projects past the base line
  // (long head, head tilted back) made the outline cross itself, and the crossing filled as a hole.
  // Walk from the back of the head toward the tip and cut the shaft where it first reaches the base.
  const ax = base[0] - tip[0], ay = base[1] - tip[1], al = Math.hypot(ax, ay) || 1;
  const onAxis = (p) => ((p[0] - tip[0]) * ax + (p[1] - tip[1]) * ay) / al;
  const stop = al + hw * 0.5;                             // keep clear of the base line by a little
  const shaft = [];
  for (const p of kept) { if (onAxis(p) <= stop) break; shaft.push(p); }
  shaft.push(base);

  const left = shaft.map((p) => add(add(p, mul(r, -hw)), sideCurve(hw)));
  const right = shaft.map((p) => add(add(p, mul(r, hw)), sideCurve(hw)));
  const cornerL = add(add(base, mul(r, -headHalf)), sideCurve(headHalf));
  const cornerR = add(add(base, mul(r, headHalf)), sideCurve(headHalf));
  const shift = mul(r, S.shift * w);                    // left/right nudge
  const outline3 = [...left, cornerL, tip, cornerR, ...right.reverse()].map((p) => add(p, shift));
  return { outline: outline3.map((p) => [p[0], p[1]]), w };
}

function drawArrow(a) {
  ctx.save();
  ctx.beginPath();
  a.outline.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.globalAlpha = S.opacity;
  if (S.glow > 0) { ctx.shadowColor = S.color; ctx.shadowBlur = 0.05 * a.w * S.glow; }
  ctx.fillStyle = S.color;
  ctx.fill();
  ctx.shadowBlur = 0;
  if (!S.outline) { ctx.restore(); return; }
  ctx.globalAlpha = Math.min(1, S.opacity * 0.6);
  ctx.lineWidth = Math.max(1, 0.006 * a.w);
  ctx.strokeStyle = '#1d5fa8';
  ctx.stroke();
  ctx.restore();
}

function drawDebug(lms, fps) {
  ctx.save();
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
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const listCams = async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  const choose = (cams) => (opt.cam && cams.find((c) => c.label.toLowerCase().includes(opt.cam)))
    || cams.find((c) => c.label && !OWN_CAM.test(c.label)); // never feed a virtual camera (OBS, Airbender) back in
  const OWN_CAM = /^airbender$|^unity video capture|virtual cam|obs virtual|obs-camera|^ndi webcam|snap camera|xsplit|manycam|e2esoft|splitcam/i; // virtual cameras: never the default
  // Open a camera, retrying while it is still held by something that is letting go of it.
  const open = async (deviceId) => {
    for (let i = 0; ; i++) {
      try { return await navigator.mediaDevices.getUserMedia({ video: deviceId ? { ...want, deviceId: { exact: deviceId } } : want, audio: false }); }
      catch (e) { if (i >= 5 || !/NotReadable|Abort|TrackStart/.test(e.name)) throw e; setStatus(`Loading… (camera busy, retry ${i + 1})`); await sleep(1500); }
    }
  };
  let pick = choose(await listCams());           // labels are known if permission was granted before
  let stream;
  if (pick) stream = await open(pick.deviceId);
  else {
    stream = await open(null);                   // first run: grant permission, then read the names
    pick = choose(await listCams());
    const current = stream.getVideoTracks()[0].getSettings().deviceId;
    if (pick && pick.deviceId !== current) {
      stream.getTracks().forEach((t) => t.stop());
      await sleep(500);
      stream = await open(pick.deviceId);
    }
  }
  const label = stream.getVideoTracks()[0].label;
  if (OWN_CAM.test(label) && !opt.cam) { stream.getTracks().forEach((t) => t.stop()); throw new Error('No webcam found.\nPlug in a webcam, then pick it in the Airbender controller.'); }
  if (opt.bridge) { // installed app: tell it which webcams exist, for the controller's picker
    const real = (await listCams()).map((c) => c.label).filter((l) => l && !OWN_CAM.test(l));
    fetch('/api/cameras', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(real) }).catch(() => {});
  }
  console.log('Airbender Arrow camera:', label);
  video.srcObject = stream;
  await video.play();
}

async function makeLandmarker() {
  const files = visionFiles = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', location.href).href);
  if (S.bald && !baldReady) baldReady = Bald.create(files).then((b) => (bald = b));
  ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: new URL('./vendor/deeplab_v3.tflite', location.href).href, delegate: 'GPU' }, runningMode: 'VIDEO', outputConfidenceMasks: false, outputCategoryMask: true })
    .then((s) => (personSeg = s)).catch((e) => console.warn('person check unavailable', e));
  const base = { modelAssetPath: new URL('./vendor/face_landmarker.task', location.href).href };
  const o = { runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true, minFaceDetectionConfidence: 0.6, minFacePresenceConfidence: 0.6, minTrackingConfidence: 0.5 };
  try { return await FaceLandmarker.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'GPU' } }); }
  catch (e) { console.warn('GPU delegate failed, using CPU', e); return await FaceLandmarker.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'CPU' } }); }
}

// ---------- zoomed detection ----------
// MediaPipe's face finder is made for selfie distance, so a face across the room is missed
// in the full frame. We look through a zoomed square crop instead: while searching, the crop
// steps through the whole frame and then smaller tiles; once a face is found the crop follows
// it, sized about 2.4x the face so the top of the head is inside.
const crop = document.createElement('canvas');
crop.width = crop.height = 640;
const cropCtx = crop.getContext('2d', { willReadFrequently: false });
let roi = null, misses = 0, searchStep = 0, hits = 0;

function searchRois(W, H) {
  const list = [null]; // null = whole frame
  for (const frac of [0.6, 0.4]) {
    const s = Math.round(H * frac);
    const nx = Math.ceil(W / (s * 0.75)), ny = Math.ceil(H / (s * 0.75));
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      list.push({ x: Math.round((W - s) * (nx > 1 ? i / (nx - 1) : 0.5)), y: Math.round((H - s) * (ny > 1 ? j / (ny - 1) : 0.5)), s });
    }
  }
  return list;
}

function detectZoomed(landmarker, t) {
  const W = canvas.width, H = canvas.height;
  let r = roi;
  if (!r) { const list = searchRois(W, H); r = list[searchStep++ % list.length]; }
  let res, toFrame;
  if (!r) {
    res = landmarker.detectForVideo(video, t);
    toFrame = (p) => p;
  } else {
    cropCtx.drawImage(video, r.x, r.y, r.s, r.s, 0, 0, crop.width, crop.height);
    res = landmarker.detectForVideo(crop, t);
    toFrame = (p) => ({ x: (r.x + p.x * r.s) / W, y: (r.y + p.y * r.s) / H, z: (p.z * r.s) / W });
  }
  const raw = res.faceLandmarks?.[0];
  if (raw) lastBlend = Object.fromEntries((res.faceBlendshapes?.[0]?.categories || []).map((k) => [k.categoryName, k.score]));
  if (raw) lastMatrix = res.facialTransformationMatrixes?.[0]?.data || null; // head rotation (used by the 3D face)
  if (!raw) {
    if (roi && ++misses > 8) { roi = null; searchStep = 0; hits = 0; }
    else if (!roi) hits = 0; // lost it: search again
    return null;
  }
  misses = 0;
  const lms = r ? raw.map(toFrame) : raw;
  // next crop: centred a little above the face centre, ~2.4x the face size
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of lms) { x0 = Math.min(x0, p.x * W); x1 = Math.max(x1, p.x * W); y0 = Math.min(y0, p.y * H); y1 = Math.max(y1, p.y * H); }
  const s = Math.min(H, Math.max(256, Math.max(x1 - x0, y1 - y0) * 2.4));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2 - (y1 - y0) * 0.15;
  roi = s >= H * 0.98 && W === H ? null
    : { s: Math.round(s), x: Math.round(Math.min(Math.max(cx - s / 2, 0), W - s)), y: Math.round(Math.min(Math.max(cy - s / 2, 0), H - s)) };
  // a face must sit on a person: checked when a face is first found, then about once a second
  if (!onPerson(lms, t)) { hits = 0; roi = null; return null; }
  // only a face found again while following it counts (one-off hits, e.g. writing on a board, don't)
  return ++hits >= 2 ? lms : null;
}

// Person check: DeepLab ("person" class) on the whole frame, refreshed every 2 s. A face only counts
// if it sits on a person, so writing on a whiteboard that the face model mistakes for a face is
// ignored. (The selfie segmenter missed people sitting back from the camera.)
let personSeg = null, personMask = null, personAt = 0, personTs = 0;
function onPerson(lms, t) {
  if (!personSeg) return true; // model still loading: don't block
  if (!personMask || t - personAt > 2000) {
    const ts = Math.max(t, personTs + 1); personTs = ts;
    try {
      const res = personSeg.segmentForVideo(video, ts);
      const m = res.categoryMask;
      if (m) personMask = { a: m.getAsUint8Array().slice(), w: m.width, h: m.height };
      res.close?.();
      personAt = t;
    } catch (e) { console.warn('person check failed', e); return true; }
  }
  const { a, w, h } = personMask;
  let n = 0;
  for (const i of [1, 151, 50, 280, 152]) { // nose, forehead, cheeks, chin (a little leeway around each)
    const x = Math.floor(lms[i].x * w), y = Math.floor(lms[i].y * h);
    let hit = false;
    for (let dy = -3; dy <= 3 && !hit; dy += 3) for (let dx = -3; dx <= 3 && !hit; dx += 3) {
      const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
      if (a[yy * w + xx] === 15) hit = true;
    }
    if (hit) n++;
  }
  return n >= 3;
}
// Standalone bridge: send each finished frame (JPEG) to the standalone app, which puts it on the
// virtual camera. One frame in flight at a time, so a slow link drops frames instead of lagging.
let bridgeWs = null, bridgeBusy = 0, bridgeFpsT = 0;
function bridgeConnect() {
  bridgeWs = new WebSocket(`ws://127.0.0.1:${opt.bridge}`);
  bridgeWs.binaryType = 'arraybuffer';
  bridgeWs.onclose = () => { bridgeWs = null; setTimeout(bridgeConnect, 1000); };
  bridgeWs.onerror = () => {};
}
// Caption line (controller: More > Caption): one line of text at captionX/captionY (0..1 of the picture),
// captionSize 1 = 4% of the picture height; shrunk to fit the width. Drawn last, on top of everything.
// When the browser view is mirrored by CSS, the text is pre-flipped so it still reads left to right.
function drawCaption() {
  if (!S.caption || !S.captionText) return;
  const W = canvas.width, H = canvas.height;
  let px = Math.max(8, H * 0.04 * S.captionSize);
  ctx.save();
  ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`;
  const tw = ctx.measureText(S.captionText).width;
  if (tw > W * 0.96) { px *= (W * 0.96) / tw; ctx.font = `700 ${px}px "Segoe UI", system-ui, sans-serif`; }
  const pre = !opt.bridge && S.mirror;
  let x = S.captionX * W;
  if (pre) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  const half = Math.min(ctx.measureText(S.captionText).width / 2, W / 2);
  x = Math.min(W - half, Math.max(half, x)); // keep the whole line on screen
  const y = Math.min(H - px * 0.35, Math.max(px * 0.85, S.captionY * H));
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, px * 0.14); ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = px * 0.25;
  ctx.strokeText(S.captionText, x, y);
  ctx.shadowBlur = 0; ctx.fillStyle = S.captionColor || '#ffffff';
  ctx.fillText(S.captionText, x, y);
  ctx.restore();
  window.__arrow.caption = { x, y, px };
}

function bridgeSend() {
  if (!bridgeWs || bridgeWs.readyState !== 1 || bridgeBusy >= 3) return; // up to 3 frames encoding at once
  if (S.face3d && glCanvas.style.display !== 'none') ctx.drawImage(glCanvas, 0, 0); // 3D head into the picture
  if (fx.busy) ctx.drawImage(fx.c, 0, 0); // effects on top
  drawCaption(); // caption line over everything
  bridgeBusy++;
  if (performance.now() - bridgeFpsT > 5000) { bridgeFpsT = performance.now(); bridgeWs.send(JSON.stringify({ fps: +fps.toFixed(1) })); } // page speed, for the app's log
  canvas.toBlob(async (b) => {
    try { if (b && bridgeWs?.readyState === 1) bridgeWs.send(await b.arrayBuffer()); } finally { bridgeBusy--; }
  }, 'image/jpeg', 0.9);
}
if (opt.bridge) bridgeConnect();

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
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      const t = performance.now();
      const lms = detectZoomed(landmarker, t);
      window.__arrow.frames++;
      const coaching = coach.active;
      glCanvas.style.display = S.face3d && !coaching ? 'block' : 'none';
      const flip = S.mirror || coaching ? 'scaleX(-1)' : ''; // pose test is always mirrored, like a mirror
      if (!opt.bridge && canvas.style.transform !== flip) canvas.style.transform = glCanvas.style.transform = fx.c.style.transform = flip;
      if (coaching) {
        coach.draw(ctx, lms, lastBlend, canvas.width, canvas.height, true); // plain picture + coach during the pose test
        fx.draw(null, canvas.width, canvas.height, S, t, null);
        if (lms) { lastFace = t; window.__arrow.faces++; }
      } else if (lms) {
        if (t - lastFace > 500) { resetFilters(); bald?.reset(); anime.reset(); anime2d.reset?.(); } // face came back: don't glide from the old spot
        if (lastBlend && (S.face3d || S.anime)) lastBlend.tongueOut = tongue.measure(ctx, lms, canvas.width, canvas.height, lastBlend); // read before anything is painted
        if (fx.wazzupOn) lastBlend = { ...(lastBlend || {}), jawOpen: Math.max(lastBlend?.jawOpen || 0, 0.6), tongueOut: 1, forceMouth: 0.6 }; // WAZZZUP!: mouth open, tongue out
        window.__arrow.lms = lms; window.__arrow.blend = lastBlend; window.__arrow.tongueRaw = tongue.raw;
        if (S.face3d) {
          if (face3d) {
            const pick = S.skinPick ? [1, 3, 5].map((i) => parseInt(S.skinColor.slice(i, i + 2), 16)) : null;
            const col = anime.colors(ctx, lms, canvas.width, canvas.height, S, pick);
            face3d.update(lms, lastBlend, canvas.width, canvas.height, S, col.skin, col.eye, lastMatrix);
            window.__arrow.f3 = face3d.debug;
          }
          window.__arrow.faces++;
        } else if (S.anime) {
          // anime head replaces the whole head (arrow is drawn inside it when bald)
          const skin = S.skinPick ? [1, 3, 5].map((i) => parseInt(S.skinColor.slice(i, i + 2), 16)) : null;
          anime2d.draw(ctx, lms, canvas.width, canvas.height, S, skin, lastBlend);
          window.__arrow.faces++;
        } else if (S.bald && bald) bald.draw(ctx, video, lms, canvas.width, canvas.height, S, t);
        lastFace = t;
        const a = buildArrow(smoothed(lms, canvas.width, canvas.height, t));
        if (a && S.arrow && !S.anime && !S.face3d) { drawArrow(a); window.__arrow.faces++; window.__arrow.lastOutline = a.outline; }
        const model = S.anime ? anime2d : S.face3d ? face3d : null;
        model?.setGlow?.(fx.glow);
        fx.draw(lms, canvas.width, canvas.height, S, t, lastBlend, model?.anchors);
        if (opt.debug) drawDebug(lms, fps);
      } else {
        fx.draw(null, canvas.width, canvas.height, S, t, null);
        if (face3d && S.face3d) face3d.clear(); // no face: don't leave a frozen 3D head behind
        if (opt.debug) debugEl.textContent = `${fps.toFixed(0)} fps · no face`;
      }

      if (opt.bridge) bridgeSend(); else drawCaption();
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
    const [landmarker] = await Promise.all([makeLandmarker(), openCamera(), loadSettings()]);
    setStatus('');
    loop(landmarker);
  } catch (e) {
    console.error(`${e?.name}: ${e?.message}`);
    let msg = e?.message || String(e);
    if (opt.bridge) { // installed app: its camera shows the problem, and the controller can pick another webcam
      if (e?.name === 'NotReadableError') msg = 'The webcam is busy or not responding.\nClose other apps using it, or pick another webcam\nin the Airbender controller.';
      if (e?.name === 'NotAllowedError') msg = 'Windows refused the webcam.\nSettings > Privacy > Camera: allow desktop apps.';
      fetch('/api/page-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: msg }) }).catch(() => {});
      navigator.mediaDevices?.enumerateDevices().then((d) => fetch('/api/cameras', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d.filter((c) => c.kind === 'videoinput' && c.label && !/^airbender$|^unity video capture|obs virtual/i.test(c.label)).map((c) => c.label)) })).catch(() => {});
    } else {
      if (e?.name === 'NotReadableError') msg = 'The camera is busy.\nHide or remove the other webcam source in OBS\n(this page opens the camera itself).';
      if (e?.name === 'NotAllowedError') msg = 'Camera permission was refused.\nStart OBS with --enable-media-stream.';
    }
    setStatus('Airbender Arrow could not start:\n' + msg);
    window.__arrow.error = msg;
  }
})();
