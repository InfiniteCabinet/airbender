// Airbender Arrow — bald effect — v1.4.0 — 2026-12-07
// Replaces the hair on top of the head with a smooth scalp in the person's own skin colour.
//  1. MediaPipe hair segmenter finds the hair (in a zoomed square around the head).
//  2. A "dome" (bald skull outline) is built from the face-oval landmarks, pushed out to the
//     skull top estimated from the face size and angle.
//  3. Hair inside the dome (and outside the face) is painted with the skin colour sampled from
//     the forehead, shaded like a round head.
//  4. Hair sticking out beyond the dome is filled in from the background around it.
import { ImageSegmenter } from './vendor/vision_bundle.mjs';

// MediaPipe face oval, upper half from the left ear over the top to the right ear
const OVAL_UPPER = [234, 127, 162, 21, 54, 103, 67, 109, 10, 338, 297, 332, 284, 251, 389, 356, 454];
const OVAL_FULL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const SKIN_SPOTS = [151, 108, 337, 9, 69, 299]; // forehead, clear of brows and glasses
// protected face area: everything below a line just above the eyebrows
const FACE_LOW = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454];
const BROWS = [300, 293, 334, 296, 336, 107, 66, 105, 63, 70]; // right brow top to left brow top // upper forehead: where the scalp joins

const SEG = 384;                    // segmenter input size
const LOW = 128;                    // size of the background-fill working image

export class Bald {
  static async create(files) {
    const base = { modelAssetPath: new URL('./vendor/hair_segmenter.tflite', location.href).href };
    const o = { runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false };
    let seg;
    try { seg = await ImageSegmenter.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'GPU' } }); }
    catch (e) { console.warn('hair segmenter GPU failed, using CPU', e); seg = await ImageSegmenter.createFromOptions(files, { ...o, baseOptions: { ...base, delegate: 'CPU' } }); }
    const person = await ImageSegmenter.createFromOptions(files, { ...o, baseOptions: { modelAssetPath: new URL('./vendor/selfie_segmenter_landscape.tflite', location.href).href, delegate: 'CPU' } });
    return new Bald(seg, person);
  }

  constructor(seg, person) {
    this.seg = seg; this.personSeg = person;
    this.person = Object.assign(document.createElement('canvas'), { width: SEG, height: SEG }); // alpha = person
    this.personCtx = this.person.getContext('2d');
    this.personImg = this.personCtx.createImageData(SEG, SEG);
    this.segCanvas = Object.assign(document.createElement('canvas'), { width: SEG, height: SEG });
    this.segCtx = this.segCanvas.getContext('2d', { willReadFrequently: true });
    this.hair = Object.assign(document.createElement('canvas'), { width: SEG, height: SEG }); // alpha = hair
    this.hairCtx = this.hair.getContext('2d');
    this.hairImg = this.hairCtx.createImageData(SEG, SEG);
    this.layer = document.createElement('canvas'); this.layerCtx = this.layer.getContext('2d');
    this.mask = document.createElement('canvas'); this.maskCtx = this.mask.getContext('2d');
    this.low = Object.assign(document.createElement('canvas'), { width: LOW, height: LOW });
    this.lowCtx = this.low.getContext('2d', { willReadFrequently: true });
    this.lowOut = Object.assign(document.createElement('canvas'), { width: LOW, height: LOW });
    this.lowOutCtx = this.lowOut.getContext('2d');
    this.skin = null; this.frame = 0; this.box = null; this.lastTs = 0; this.smooth = new Map();
  }

  // ema on landmark pixels so the outline doesn't shimmer
  px(lms, i, W, H) {
    const p = lms[i], k = this.smooth.get(i);
    const v = [p.x * W, p.y * H, p.z * W];
    if (!k) { this.smooth.set(i, v); return v; }
    for (let j = 0; j < 3; j++) k[j] += 0.5 * (v[j] - k[j]);
    return k;
  }
  reset() { this.smooth.clear(); this.haveHair = false; }

  // skin colour: a grid of small patches over the forehead (between the brows and the hairline);
  // the darkest and brightest quarter are dropped (shadows, shine), the rest averaged
  sampleSkin(ctx, lms, W, H, w) {
    const P = (i) => this.px(lms, i, W, H);
    const top = P(10), chin = P(152);
    let ux = top[0] - chin[0], uy = top[1] - chin[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const rx = -uy, ry = ux;
    const brow = BROWS.map(P).reduce((s, p) => [s[0] + p[0] / BROWS.length, s[1] + p[1] / BROWS.length], [0, 0]);
    const r = Math.max(2, Math.round(w * 0.015));
    const cols = [];
    for (const a of [0.3, 0.5, 0.7]) for (const b of [-0.16, -0.06, 0.06, 0.16]) {
      const x = brow[0] + (top[0] - brow[0]) * a + rx * b * w, y = brow[1] + (top[1] - brow[1]) * a + ry * b * w;
      if (x < r || y < r || x > W - r || y > H - r) continue;
      const d = ctx.getImageData(Math.round(x - r), Math.round(y - r), 2 * r, 2 * r).data;
      let R = 0, G = 0, B = 0, n = 0;
      for (let k = 0; k < d.length; k += 4) { R += d[k]; G += d[k + 1]; B += d[k + 2]; n++; }
      if (n) cols.push([R / n, G / n, B / n]);
    }
    if (cols.length < 3) return;
    cols.sort((p, q) => p[0] + p[1] + p[2] - (q[0] + q[1] + q[2]));
    const mid = cols.slice(Math.floor(cols.length / 4), Math.ceil((cols.length * 3) / 4));
    const m = [0, 1, 2].map((k) => mid.reduce((s, c) => s + c[k], 0) / mid.length);
    if (!this.skin) this.skin = m; else for (let j = 0; j < 3; j++) this.skin[j] += 0.2 * (m[j] - this.skin[j]);
    window.__arrow && (window.__arrow.skin = this.skin.map(Math.round));
  }
  // Draws the bald head onto ctx (which already holds the video frame). S = live settings.
  draw(ctx, source, lms, W, H, S, t) {
    const L = (i) => this.px(lms, i, W, H);
    const left = L(234), right = L(454), top = L(10), chin = L(152);
    const w = Math.hypot(right[0] - left[0], right[1] - left[1], right[2] - left[2]);
    if (w < 30) return;
    if (this.frame++ % 10 === 0 || !this.skin) this.sampleSkin(ctx, lms, W, H, w);

    // 2D frame: c = middle between the ears, u2 = image "up" of the head, r2 = across
    const c = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
    let u2 = [top[0] - chin[0], top[1] - chin[1]]; const ul = Math.hypot(...u2); u2 = [u2[0] / ul, u2[1] / ul];
    const along = (p) => (p[0] - c[0]) * u2[0] + (p[1] - c[1]) * u2[1];

    // Skull: a 3D ellipsoid in the head's own frame (r across, u up, f forward), placed so the
    // hairline point lies on it, then seen from the camera. Its outline above ear level is the
    // bald dome, so it turns with the head and stays behind the face.
    const v3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const n3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const r3 = n3(v3(right, left));
    const upRaw = v3(top, chin), ud = d3(upRaw, r3);
    const u3 = n3([upRaw[0] - r3[0] * ud, upRaw[1] - r3[1] * ud, upRaw[2] - r3[2] * ud]);
    let f3 = n3([r3[1] * u3[2] - r3[2] * u3[1], r3[2] * u3[0] - r3[0] * u3[2], r3[0] * u3[1] - r3[1] * u3[0]]);
    if (f3[2] > 0) f3 = [-f3[0], -f3[1], -f3[2]];
    const ds = S.domeSize, ra = 0.52 * w * ds, rf = 0.62 * w * ds, ru = 0.7 * w * ds;
    const ph = (30 * Math.PI) / 180; // hairline sits 30° up the skull
    const C = [0, 1, 2].map((k) => top[k] - f3[k] * 0.62 * w * Math.cos(ph) - u3[k] * 0.7 * w * Math.sin(ph));
    const earMid = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, (left[2] + right[2]) / 2];
    const hEar = d3(v3(earMid, C), u3) - 0.05 * w;
    const pts = [];
    const el0 = Math.asin(Math.max(-1, Math.min(1, hEar / ru)));
    for (let k = 0; k <= 8; k++) {
      const el = el0 + ((Math.PI / 2 - el0) * k) / 8;
      for (let az = 0; az < 360; az += 12) {
        const A = (az * Math.PI) / 180, ce = Math.cos(el);
        const x = ra * ce * Math.cos(A), y = rf * ce * Math.sin(A), z = ru * Math.sin(el);
        pts.push([C[0] + r3[0] * x + f3[0] * y + u3[0] * z, C[1] + r3[1] * x + f3[1] * y + u3[1] * z]);
      }
    }
    const dome = hull(pts);
    // face kept as-is: the lower face plus everything up to a little above the eyebrows
    // (hair can then be removed right down to the real hairline)
    const lift = 0.05 * w;
    const oval = FACE_LOW.map((i) => L(i)).concat(BROWS.map((i) => { const p = L(i); return [p[0] + u2[0] * lift, p[1] + u2[1] * lift]; }));
    // working box around the dome
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of dome.concat(oval)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const side = Math.max(x1 - x0, y1 - y0) * 1.25;
    const bx = Math.round(Math.max(0, Math.min(W - side, (x0 + x1) / 2 - side / 2)));
    const by = Math.round(Math.max(0, Math.min(H - side, (y0 + y1) / 2 - side / 2)));
    const bs = Math.round(Math.min(side, W, H));
    if (bs < 32) return;

    // 1. hair mask (segmenter on a square crop of the head)
    this.segCtx.drawImage(source, bx, by, bs, bs, 0, 0, SEG, SEG);
    const ts = Math.max(t, this.lastTs + 1); this.lastTs = ts;
    const runSeg = this.frame % 2 === 0 || !this.haveHair; // hair finder every 2nd frame
    const res = runSeg ? this.seg.segmentForVideo(this.segCanvas, ts) : null;
    const masks = res?.confidenceMasks;
    const hm = masks?.[masks.length > 1 ? 1 : 0]?.getAsFloat32Array();
    if (hm) {
      const d = this.hairImg.data;
      for (let i = 0, j = 0; i < hm.length; i++, j += 4) { d[j] = d[j + 1] = d[j + 2] = 255; d[j + 3] = Math.min(255, hm[i] * 320); }
      this.hairCtx.putImageData(this.hairImg, 0, 0);
      this.haveHair = true;
    }
    res?.close?.();
    if (runSeg) { // person outline: keeps the cap inside the real head
      const pr = this.personSeg.segmentForVideo(this.segCanvas, ts);
      const pm = pr.confidenceMasks?.[0];
      if (pm) {
        const a = pm.getAsFloat32Array(), d = this.personImg.data, sx = pm.width / SEG, sy = pm.height / SEG;
        for (let y = 0; y < SEG; y++) for (let x = 0; x < SEG; x++) {
          const j = (y * SEG + x) * 4; d[j] = d[j + 1] = d[j + 2] = 255;
          d[j + 3] = Math.min(255, a[Math.floor(y * sy) * pm.width + Math.floor(x * sx)] * 300);
        }
        this.personCtx.putImageData(this.personImg, 0, 0);
      }
      pr.close?.();
    }

    // layer canvases sized to the working box
    if (this.layer.width !== bs) { this.layer.width = this.layer.height = this.mask.width = this.mask.height = bs; }
    const sc = bs / SEG, feather = Math.max(1, w * 0.012);
    const path = (g, pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x - bx, y - by) : g.moveTo(x - bx, y - by))); g.closePath(); };

    // 4. hair outside the dome -> background fill (low-res normalised blur of the non-hair, non-head pixels)
    if (S.baldFill > 0) this.fillOutside(ctx, source, dome, oval, bx, by, bs, path, feather, S);

    // 2+3. scalp: inside dome, outside face, where there is hair (slightly grown)
    const m = this.maskCtx;
    m.clearRect(0, 0, bs, bs);
    m.globalCompositeOperation = 'source-over';
    m.filter = `blur(${feather * 1.5}px)`;
    m.drawImage(this.hair, 0, 0, SEG, SEG, 0, 0, bs, bs);
    m.drawImage(this.hair, 0, 0, SEG, SEG, 0, 0, bs, bs); // twice = grows the mask a little
    // plus the whole dome above the hairline, fading in from just above the brows, so the
    // band of hair at the hairline goes even where the hair finder misses it
    const browAlong = Math.max(...BROWS.map((i) => along(L(i))));
    const g0 = along(top) * 0.25 + browAlong * 0.75, g1 = along(top) + 0.04 * w;
    const lg = m.createLinearGradient(c[0] + u2[0] * g0 - bx, c[1] + u2[1] * g0 - by, c[0] + u2[0] * g1 - bx, c[1] + u2[1] * g1 - by);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(255,255,255,1)');
    m.filter = `blur(${feather}px)`;
    path(m, dome); m.fillStyle = lg; m.fill();
    m.globalCompositeOperation = 'destination-in';
    path(m, dome); m.fillStyle = '#fff'; m.fill();
    m.drawImage(this.person, 0, 0, SEG, SEG, 0, 0, bs, bs); // never outside the real head
    m.globalCompositeOperation = 'destination-out';
    m.filter = `blur(${feather * 3}px)`;
    path(m, oval); m.fill();
    m.filter = 'none';

    // skin layer: own skin colour, shaded like a sphere, lit from the front-top
    // skin colour: picked in the controller, or sampled from the forehead
    const sk = S.skinPick && /^#[0-9a-f]{6}$/i.test(S.skinColor) ? [1, 3, 5].map((i) => parseInt(S.skinColor.slice(i, i + 2), 16)) : this.skin || [200, 160, 140];
    const adj = (k) => {
      const b = 1 + S.skinBrightness, wm = S.skinWarmth * 0.18;
      return `rgb(${Math.min(255, sk[0] * b * (1 + wm) * k)}, ${Math.min(255, sk[1] * b * k)}, ${Math.min(255, sk[2] * b * (1 - wm) * k)})`;
    };
    const g = this.layerCtx;
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, bs, bs);
    const domeTopAlong = Math.max(...dome.map(along));
    const hx = c[0] + u2[0] * domeTopAlong * 0.62 - bx, hy = c[1] + u2[1] * domeTopAlong * 0.62 - by;
    const grad = g.createRadialGradient(hx, hy, 0, hx, hy, w * 0.75);
    grad.addColorStop(0, adj(1.0 + 0.08 * S.shine));
    grad.addColorStop(0.4, adj(1.0));
    grad.addColorStop(0.75, adj(0.95));
    grad.addColorStop(1, adj(0.86));
    g.fillStyle = grad;
    g.fillRect(0, 0, bs, bs);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(this.mask, 0, 0);
    ctx.drawImage(this.layer, bx, by);
  }

  fillOutside(ctx, source, dome, oval, bx, by, bs, path, feather, S) {
    // low-res copies: frame, hair-outside-dome mask, "valid background" weight
    const N = LOW, s = N / bs;
    const lc = this.lowCtx;
    lc.globalCompositeOperation = 'source-over'; lc.filter = 'none';
    lc.drawImage(source, bx, by, bs, bs, 0, 0, N, N);
    const img = lc.getImageData(0, 0, N, N);
    // hair mask low-res
    lc.clearRect(0, 0, N, N);
    lc.drawImage(this.hair, 0, 0, SEG, SEG, 0, 0, N, N);
    const hairA = lc.getImageData(0, 0, N, N).data;
    // head (dome + face) mask low-res
    lc.clearRect(0, 0, N, N);
    lc.save(); lc.scale(s, s); lc.fillStyle = '#fff'; path(lc, dome); lc.fill(); path(lc, oval); lc.fill(); lc.restore();
    const headA = lc.getImageData(0, 0, N, N).data;

    const fillA = new Float32Array(N * N), wgt = new Float32Array(N * N);
    const r = new Float32Array(N * N), gg = new Float32Array(N * N), b = new Float32Array(N * N);
    let any = false;
    for (let i = 0; i < N * N; i++) {
      const hair = hairA[i * 4 + 3] / 255, head = headA[i * 4 + 3] / 255;
      const out = hair > 0.35 && head < 0.5 ? 1 : 0;
      fillA[i] = out; if (out) any = true;
      const v = hair < 0.15 && head < 0.05 ? 1 : 0; // clean background only
      wgt[i] = v; r[i] = img.data[i * 4] * v; gg[i] = img.data[i * 4 + 1] * v; b[i] = img.data[i * 4 + 2] * v;
    }
    if (!any) return;
    // grow the fill area a bit, then blur weighted colours (normalised convolution)
    const grow = dilate(fillA, N, 2);
    for (const arr of [r, gg, b, wgt]) for (let k = 0; k < 3; k++) boxBlur(arr, N, 4);
    const out = this.lowOutCtx.createImageData(N, N);
    for (let i = 0; i < N * N; i++) {
      const ww = wgt[i] > 1e-3 ? wgt[i] : 0;
      out.data[i * 4] = ww ? r[i] / ww : 0; out.data[i * 4 + 1] = ww ? gg[i] / ww : 0; out.data[i * 4 + 2] = ww ? b[i] / ww : 0;
      out.data[i * 4 + 3] = ww ? grow[i] * 255 * S.baldFill : 0;
    }
    this.lowOutCtx.putImageData(out, 0, 0);
    ctx.save();
    ctx.filter = `blur(${feather}px)`;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.lowOut, bx, by, bs, bs);
    ctx.restore();
  }
}

function boxBlur(a, N, rad) {
  const tmp = new Float32Array(N * N);
  for (let y = 0; y < N; y++) { // horizontal
    let acc = 0; const row = y * N;
    for (let x = -rad; x <= rad; x++) acc += a[row + Math.min(N - 1, Math.max(0, x))];
    for (let x = 0; x < N; x++) {
      tmp[row + x] = acc / (2 * rad + 1);
      acc += a[row + Math.min(N - 1, x + rad + 1)] - a[row + Math.max(0, x - rad)];
    }
  }
  for (let x = 0; x < N; x++) { // vertical
    let acc = 0;
    for (let y = -rad; y <= rad; y++) acc += tmp[Math.min(N - 1, Math.max(0, y)) * N + x];
    for (let y = 0; y < N; y++) {
      a[y * N + x] = acc / (2 * rad + 1);
      acc += tmp[Math.min(N - 1, y + rad + 1) * N + x] - tmp[Math.max(0, y - rad) * N + x];
    }
  }
}

function dilate(a, N, rad) {
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!a[y * N + x]) continue;
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < N && xx >= 0 && xx < N) out[yy * N + xx] = 1;
    }
  }
  return out;
}

// convex hull (monotone chain) of 2D points
function hull(p) {
  p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}