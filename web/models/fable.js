// Dance-off 3D character "fable" — v1.2.0 — 2026-12-07
// A bald airbender-monk toon head in three.js: one sculpted head mesh, the arrow drawn by the head's own
// shader (so it is crisp at any angle), flat cartoon features laid onto the real surface (eyes, brows,
// nose line, mouth) and rebuilt each frame from the expression, ears, tongue, and a full outfit (neck,
// gold V collar with flared points, orange robe over both shoulders and the chest).
// Head units: 1 = face width; origin = middle of the skull; +X picture right, +Y up, +Z toward the camera.
import * as THREE from '../vendor/three.module.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const INK = 0x1c1410, SHADOW = '#c98a5c', TAN = '#e4ac7e', LINE = 0.024;

function toonRamp() {
  const t = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// tall round skull, full cheeks, soft rounded chin, with a little relief so the profile is not a ball
function sculpt(x, y, z) {
  if (y >= 0) { x *= 1.04; y *= 1.06; }
  else {
    const k = Math.min(1, -y / 0.6), r = Math.sqrt(Math.max(1 - k * k, 1e-4));
    const full = Math.min(1.6, Math.pow(1 - Math.pow(k, 3.1), 1 / 3.1) / r);
    const back = ss(0, 0.3, -z / 0.6);
    x *= 1.04 * full * (1 - 0.2 * ss(0.4, 1, k));
    z *= z > 0 ? full : 1 - 0.3 * ss(0.3, 1, k);
    y *= 1.38 - 0.36 * back * k;
  }
  if (z > 0) {
    const G = (v, c, s) => Math.exp(-(((v - c) / s) ** 2)), cx = (s) => Math.exp(-((x / s) ** 2));
    z += ss(0, 0.25, z) * (0.025 * G(y, -0.03, 0.08) * cx(0.38)    // brow ridge
      - 0.03 * G(y, -0.2, 0.1) * cx(0.45)                          // eye plane set back
      + 0.035 * G(y, -0.56, 0.14) * cx(0.3)                        // muzzle and cheeks
      + 0.06 * G(y, -0.76, 0.09) * cx(0.22));                      // chin
  }
  return [x, y, z];
}
function headGeometry() {
  const g = new THREE.SphereGeometry(0.6, 72, 48, -Math.PI / 2); // seam at the back
  const p = g.attributes.position;
  g.setAttribute('sph', new THREE.BufferAttribute(new Float32Array(p.array), 3)); // where each point was on the ball (for the arrow)
  for (let i = 0; i < p.count; i++) { const v = sculpt(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, v[0], v[1], v[2]); }
  g.computeVertexNormals();
  return g;
}

// front-surface height map of the face: z at (x, y), so flat features can be laid on the surface cheaply
class HeightMap {
  constructor() { this.x0 = -0.8; this.y0 = -1.0; this.st = 0.006; this.nx = 268; this.ny = 300; this.d = new Float32Array(this.nx * this.ny).fill(-1); }
  add(geo, m) {
    const p = geo.attributes.position, ix = geo.index.array, v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const { x0, y0, st, nx, ny, d } = this;
    for (let t = 0; t < ix.length; t += 3) {
      for (let k = 0; k < 3; k++) { v[k].fromBufferAttribute(p, ix[t + k]); if (m) v[k].applyMatrix4(m); }
      const [a, b, c] = v, area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      if (area <= 1e-9) continue; // facing away
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - x0) / st)), i1 = Math.min(nx - 1, Math.ceil((Math.max(a.x, b.x, c.x) - x0) / st));
      const j0 = Math.max(0, Math.floor((Math.min(a.y, b.y, c.y) - y0) / st)), j1 = Math.min(ny - 1, Math.ceil((Math.max(a.y, b.y, c.y) - y0) / st));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * st, py = y0 + j * st;
        const w0 = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area, w1 = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area, w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        const z = w0 * a.z + w1 * b.z + w2 * c.z, q = j * nx + i;
        if (z > d[q]) d[q] = z;
      }
    }
  }
  z(x, y) {
    const fx = clamp((x - this.x0) / this.st, 0, this.nx - 1.001), fy = clamp((y - this.y0) / this.st, 0, this.ny - 1.001);
    const i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, d = this.d, q = j * this.nx + i;
    const g = (k) => Math.max(d[k], 0);
    return lerp(lerp(g(q), g(q + 1), a), lerp(g(q + this.nx), g(q + this.nx + 1), a), b);
  }
}

// a grid of quads whose points are set by fn(u, v) -> [x, y, lift] and dropped onto the face surface
class Strip {
  constructor(n, m, mat, hm, order = 0) {
    this.n = n; this.m = m; this.hm = hm;
    const g = new THREE.BufferGeometry(), idx = [];
    this.pos = new THREE.BufferAttribute(new Float32Array((n + 1) * (m + 1) * 3), 3);
    g.setAttribute('position', this.pos);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  set(fn) {
    const { n, m, pos, hm } = this; let k = 0;
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const p = fn(i / n, j / m); pos.setXYZ(k++, p[0], p[1], hm.z(p[0], p[1]) + p[2]); }
    pos.needsUpdate = true;
    return this;
  }
}
const disc = (cx, cy, rx, ry, lift) => (u, v) => { const t = u * Math.PI * 2; return [cx + Math.cos(t) * rx * v, cy + Math.sin(t) * ry * v, lift]; };
// a line of the given half width through points [[x, y], ...]
function stroke(pts, hw, lift) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)));
  return (u, v) => { const p = c.getPoint(u), t = c.getTangent(u); const o = (v - 0.5) * 2 * hw; return [p.x - t.y * o, p.y + t.x * o, lift]; };
}

const EYE = { x: 0.25, y: -0.2, a: 0.14, b: 0.112 }, MOUTH_Y = -0.62;

export class Face3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false, stencil: true });
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1e5, 1e5);
    this.scene.add(new THREE.AmbientLight(0xffffff, 2.51));            // lit = the colour itself, shadow = 0.8 of it
    const sun = new THREE.DirectionalLight(0xffffff, 0.63); sun.position.set(0.55, 0.6, 1.0); this.scene.add(sun);
    this.ramp = toonRamp();
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.body = new THREE.Group(); this.scene.add(this.body);          // outfit: follows the head's place, not its tilt
    this.pose = null; this.debug = {}; this.glow = 0; this.built = false; this.anchors = null;
    this.uni = { uArrow: { value: new THREE.Vector4(0.13, 0.34, 1.08, 1.62) }, uArrowCol: { value: new THREE.Color('#6f8fb0') }, uArrowOn: { value: 1 }, uGlow: { value: 0 } };
  }

  build(skinHex) {
    const skinCol = new THREE.Color(skinHex || TAN).lerp(new THREE.Color(TAN), 0.8);
    if (this.built) { this.skin.color.copy(skinCol); return; }
    this.built = true;
    const toon = (color, side = THREE.FrontSide) => new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, side });
    const flat = (color, extra = {}) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, ...extra });
    // ink outline of constant width: the back faces pushed out along the normals
    const inkMat = (wd) => {
      const m = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.inkW = { value: wd };
        sh.vertexShader = 'uniform float inkW;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * inkW;');
      };
      return m;
    };
    const outlined = (mesh, wd = LINE) => { mesh.add(new THREE.Mesh(mesh.geometry, inkMat(wd))); return mesh; };
    const ball = (rx, ry, rz, ws = 24, hs = 16) => { const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); g.computeVertexNormals(); return g; };
    const ink = flat(INK), shadowFlat = flat(SHADOW), shadowSkin = toon(SHADOW);

    // ----- head: skin with the arrow painted by the shader -----
    const skin = toon(skinCol); this.skin = skin;
    const headMat = toon(skinCol); headMat.color = skin.color;
    headMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = 'attribute vec3 sph;\nvarying vec3 vSph;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSph = sph;');
      sh.fragmentShader = `varying vec3 vSph;
uniform vec4 uArrow; uniform vec3 uArrowCol; uniform float uArrowOn; uniform float uGlow;
float aaStep(float d) { float w = min(fwidth(d) * 0.8, 0.01) + 1e-5; return smoothstep(-w, w, d); }
` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  float ax = abs(vSph.x) * 1.04, phi = atan(vSph.z, vSph.y);           // sideways distance; angle from the crown toward the face
  float shaft = min(uArrow.x - ax, min(phi + 2.3, uArrow.z - phi + 0.02) * 0.6);
  float headm = min(uArrow.y * (uArrow.w - phi) / (uArrow.w - uArrow.z) - ax, (phi - uArrow.z) * 0.6);
  float arrowMask = uArrowOn * max(aaStep(shaft), aaStep(headm));
  diffuseColor.rgb = mix(diffuseColor.rgb, uArrowCol, arrowMask);`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.9, 0.98, 1.0), arrowMask * uGlow);`);
    };
    const headGeo = headGeometry();
    const head = outlined(new THREE.Mesh(headGeo, headMat));
    this.root.add(head);
    const hm = new HeightMap(); hm.add(headGeo); this.hm = hm;
    const H = (x, y) => hm.z(x, y);

    // ----- nose: a small bump (same skin), hook line and nostril, shadow under it -----
    const nose = outlined(new THREE.Mesh(ball(0.06, 0.055, 0.085, 20, 14), skin));
    nose.position.set(0, -0.455, H(0, -0.455) - 0.035); head.add(nose);
    nose.updateMatrix(); hm.add(nose.geometry, nose.matrix);
    const add = (strip) => { head.add(strip.mesh); return strip; };
    add(new Strip(20, 3, shadowFlat, hm)).set(disc(0, -0.525, 0.052, 0.017, 0.004));
    add(new Strip(16, 1, ink, hm)).set(stroke([[0.03, -0.37], [0.054, -0.43], [0.048, -0.475], [0.014, -0.498], [-0.03, -0.488]], 0.0105, 0.006));
    add(new Strip(8, 1, ink, hm)).set(stroke([[-0.052, -0.455], [-0.064, -0.48], [-0.046, -0.497]], 0.008, 0.006));

    // ----- ears: big, cupped forward, with a darker bowl and a "C" ridge -----
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(sx * 0.68, -0.19, -0.04); g.rotation.set(0, sx * 0.6, -sx * 0.1); head.add(g);
      g.add(outlined(new THREE.Mesh(ball(0.17, 0.26, 0.06), skin), 0.026));
      const bowl = new THREE.Mesh(ball(0.105, 0.18, 0.064, 20, 12), shadowSkin); bowl.position.set(sx * 0.03, -0.01, 0.004); g.add(bowl);
      const arc = Math.PI * 0.95, rg = new THREE.TorusGeometry(0.1, 0.008, 6, 20, arc);
      rg.rotateZ(sx > 0 ? -arc / 2 : Math.PI - arc / 2); rg.scale(0.6, 1.05, 1);
      const ridge = new THREE.Mesh(rg, ink); ridge.position.set(sx * 0.04, 0, 0.05); g.add(ridge);
    }

    // ----- eyes (rebuilt each frame for blinks), stencil keeps each iris inside its white -----
    const whiteMat = flat(0xf3efe6, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    const inEye = { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc };
    const irisMat = flat(0x5d3f2e, inEye), pupilMat = flat(0x1b100c, inEye), glintMat = flat(0xffffff, inEye);
    this.whiteMat = whiteMat;
    this.eyes = [];
    for (const sx of [-1, 1]) {
      const e = { sx, white: add(new Strip(30, 3, whiteMat, hm, 1)), iris: add(new Strip(24, 2, irisMat, hm, 2)), pupil: add(new Strip(20, 2, pupilMat, hm, 3)), glint: add(new Strip(12, 2, glintMat, hm, 4)),
        top: add(new Strip(18, 1, ink, hm, 5)), low: add(new Strip(10, 1, ink, hm, 5)), shut: add(new Strip(12, 1, ink, hm)), brow: add(new Strip(12, 1, ink, hm)) };
      this.eyes.push(e);
    }

    // ----- mouth (rebuilt each frame) -----
    const M = (n, m, mat, o = 0) => add(new Strip(n, m, mat, hm, o));
    this.mouth = { line: M(20, 1, ink), lip: M(16, 2, shadowFlat), inner: M(16, 4, flat(0x6a1c28)), teeth: M(16, 1, flat(0xfbf6ee)), tongue: M(12, 2, flat(0xe2707c)),
      top: M(16, 1, ink), bot: M(16, 1, ink), tick: [M(5, 1, ink), M(5, 1, ink)] };
    this.mouth.lip.set(disc(0, MOUTH_Y - 0.108, 0.055, 0.013, 0.004));
    // tongue that sticks out
    this.tongueOut = outlined(new THREE.Mesh(ball(0.095, 0.15, 0.036, 20, 14), toon('#e8697a')), 0.016);
    this.tongueOut.visible = false; head.add(this.tongueOut);
    // the tongue always shows over the collar (it only appears when the face is toward the camera)
    this.tongueOut.renderOrder = 11; this.tongueOut.material.depthTest = false;
    this.tongueOut.children[0].renderOrder = 10; this.tongueOut.children[0].material.depthTest = false;

    // ----- outfit. Body units = head units; origin = neck base, 1.05 under the head centre -----
    {
      const gold = toon('#e3aa3c'), goldIn = toon('#b47a26', THREE.BackSide), robe = toon('#c9542a');
      const neck = outlined(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.8, 24), shadowSkin));
      neck.position.set(0, 0.3, 0.06); this.body.add(neck);
      const sh = outlined(new THREE.Mesh(ball(1.9, 0.62, 0.62, 40, 20), robe)); sh.position.set(0, -0.6, -0.08); this.body.add(sh);     // chest top
      for (const sx of [-1, 1]) { const s2 = outlined(new THREE.Mesh(ball(0.98, 0.56, 0.58, 32, 16), robe)); s2.position.set(sx * 1.12, -0.46, -0.1); this.body.add(s2); }
      const drape = outlined(new THREE.Mesh(ball(0.95, 0.42, 0.25, 32, 14), robe)); drape.position.set(0, 0.1, -0.27); this.body.add(drape); // robe rising behind the neck: hides the real shoulders beside the collar // shoulders, high enough to hide the real ones
      const cg = new THREE.CylinderGeometry(1, 1.05, 2.6, 40, 1, true); cg.scale(1.6, 1, 0.6); cg.computeVertexNormals();
      const chest = outlined(new THREE.Mesh(cg, robe)); chest.position.set(0, -1.9, -0.08); this.body.add(chest);
      // robe wrap-over edge and folds
      const tube = (pts, r = 0.012) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 24, r, 6), ink);
      this.body.add(tube([[0.04, -0.15, 0.35], [0.14, -0.3, 0.47], [0.26, -0.8, 0.535], [0.3, -1.5, 0.53], [0.32, -2.4, 0.53]]));
      // collar: tall band leaning out, V opening at the front (theta 0), two flared points beside the jaw
      const N = 64, Mv = 8, pos = [], idx = [];
      const Pc = (t, v) => {
        const gap = 0.07 + 0.82 * v, th = gap + t * (Math.PI * 2 - 2 * gap);
        const d = Math.min(th, Math.PI * 2 - th), f = Math.exp(-(((d - gap) / 0.55) ** 2));
        const r = (0.33 + 0.17 * v) * (1 + 0.24 * f * v);
        return [r * Math.sin(th), 0.0 + v * (0.4 + 0.12 * f), r * Math.cos(th) + 0.05];
      };
      for (let j = 0; j <= Mv; j++) for (let i = 0; i <= N; i++) pos.push(...Pc(i / N, j / Mv));
      for (let j = 0; j < Mv; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const cgeo = new THREE.BufferGeometry(); cgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cgeo.setIndex(idx); cgeo.computeVertexNormals();
      const collar = outlined(new THREE.Mesh(cgeo, gold)); collar.add(new THREE.Mesh(cgeo, goldIn)); this.body.add(collar);
      const edge = (fn, n) => { const a = []; for (let i = 0; i <= n; i++) a.push(fn(i / n)); return tube(a, 0.013); };
      this.body.add(edge((t) => Pc(t, 1), 64), edge((v) => Pc(0, v), 8), edge((v) => Pc(1, v), 8));
    }
    this.expressions({});
  }

  settings(S) {
    const hw = 0.104 * (S.width || 1.3), hh = 0.34 * (S.head || 1);
    const tip = (99 - (S.lift ?? 0.5) * 12) * Math.PI / 180, base = tip - 0.3 * (S.headLength || 1.81);
    this.uni.uArrow.value.set(hw, hh, base, tip);
    this.uni.uArrowOn.value = S.arrow === false ? 0 : 1;
  }

  resize(W, H) {
    if (this.canvas.width === W && this.canvas.height === H) return;
    this.renderer.setSize(W, H, false);
    this.camera.left = 0; this.camera.right = W; this.camera.top = 0; this.camera.bottom = -H;
    this.camera.updateProjectionMatrix();
  }

  // landmarks (normalised) -> head pose in picture pixels; blend = { name: score }
  update(lms, blend, W, H, S, skinRgb, eyeHex, mat) {
    this.resize(W, H);
    const skinHex = skinRgb ? '#' + skinRgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('') : TAN;
    this.build(skinHex); this.settings(S);
    const P = (i) => new THREE.Vector3(lms[i].x * W, -lms[i].y * H, -lms[i].z * W);
    const L = P(234), R = P(454), top = P(10), chin = P(152), mid = P(168);
    const w = L.distanceTo(R);
    const xr = R.clone().sub(L).normalize();
    const up = top.clone().sub(chin);
    const yu = up.sub(xr.clone().multiplyScalar(up.dot(xr))).normalize();
    const zf = new THREE.Vector3().crossVectors(xr, yu).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xr, yu, zf));
    // MediaPipe's head-pose matrix turns more truly than the cheek points (their depth is squashed)
    if (mat) { const m = new THREE.Matrix4().fromArray(mat); q.setFromRotationMatrix(new THREE.Matrix4().extractRotation(m)); }
    this.debug = { lmYaw: Math.asin(clamp(-zf.x, -1, 1)) * 57.3, matYaw: mat ? new THREE.Euler().setFromQuaternion(q, 'YXZ').y * 57.3 : null };
    const size = w * (S.animeSize || 1.1) * 1.1;
    const zq = new THREE.Vector3(0, 0, 1).applyQuaternion(q), yq = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const center = mid.clone().sub(zq.multiplyScalar(0.47 * w)).add(yq.multiplyScalar(0.06 * w));
    if (!this.pose) this.pose = { q, center, size };
    else { this.pose.q.slerp(q, 0.5); this.pose.center.lerp(center, 0.5); this.pose.size += 0.3 * (size - this.pose.size); }
    this.applyPose();
    this.expressions(blend);
    this.renderer.render(this.scene, this.camera);
    this.anchors = this.screenAnchors(W, H);
  }

  // where the eyes are on screen, for the shared effects layer; the arrow and eyes glow inside the model (setGlow)
  screenAnchors(W, H) {
    if (!this.built || !this.pose) return null;
    this.root.updateMatrixWorld(true);
    const pts = [-1, 1].map((sx) => { const v = new THREE.Vector3(sx * EYE.x, EYE.y, this.hm.z(sx * EYE.x, EYE.y)).applyMatrix4(this.root.matrixWorld); return [v.x, -v.y]; });
    const r = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) * 0.32;
    const mo = new THREE.Vector3(0, MOUTH_Y, this.hm.z(0, MOUTH_Y)).applyMatrix4(this.root.matrixWorld);
    return { mouth: [mo.x, -mo.y], eyes: pts.map(([x, y]) => ({ x, y, r })), arrow: null, arrowDone: true };
  }

  // the character on its own at a set angle (no camera, no tracking)
  studio(S, skinHex, eyeHex, W, H, yawDeg, pitchDeg, blend = {}) {
    this.resize(W, H);
    this.build(skinHex); this.settings(S);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchDeg / 57.3, yawDeg / 57.3, 0, 'YXZ'));
    this.pose = { q, center: new THREE.Vector3(W / 2, -H * 0.37, 0), size: H * 0.36 };
    this.applyPose();
    this.expressions(blend);
    this.renderer.render(this.scene, this.camera);
    this.anchors = this.screenAnchors(W, H);
  }

  applyPose() {
    const { q, center, size } = this.pose;
    this.root.position.copy(center); this.root.quaternion.copy(q); this.root.scale.setScalar(size);
    const yaw = new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
    this.body.position.set(center.x, center.y - 1.05 * size, center.z - 0.15 * size);
    this.body.rotation.set(0, yaw * 0.35, 0);
    this.body.scale.setScalar(size);
  }

  setGlow(v) {
    this.glow = clamp(+v || 0, 0, 1);
    this.uni.uGlow.value = this.glow;
    if (this.whiteMat) this.whiteMat.color.set(0xf3efe6).lerp(new THREE.Color(0xe2f6ff), this.glow);
  }

  expressions(blend) {
    const b = (n) => (blend && blend[n]) || 0;
    const gx = clamp((b('eyeLookOutLeft') - b('eyeLookInLeft') + b('eyeLookInRight') - b('eyeLookOutRight')) / 2, -1, 1);
    const gy = clamp((b('eyeLookUpLeft') + b('eyeLookUpRight') - b('eyeLookDownLeft') - b('eyeLookDownRight')) / 2, -1, 1);
    const smile = clamp((b('mouthSmileLeft') + b('mouthSmileRight')) / 2, 0, 1);
    const { x: ex, y: ey, a, b: eb } = EYE;
    for (const e of this.eyes) {
      const sx = e.sx, cx = sx * ex;
      // picture-left eye (sx -1) is the person's right eye when the picture is not mirrored
      const open = clamp(1 - ((sx < 0 ? b('eyeBlinkRight') : b('eyeBlinkLeft')) - 0.15) / 0.55, 0, 1);
      const shut = open < 0.18;
      for (const k of ['white', 'iris', 'pupil', 'glint', 'top', 'low']) e[k].mesh.visible = !shut;
      e.shut.mesh.visible = shut;
      e.iris.mesh.visible = e.pupil.mesh.visible = e.glint.mesh.visible = !shut && this.glow < 0.5;
      if (shut) {
        const happy = smile > 0.4 ? -1 : 1;
        e.shut.set((u, v) => { const t = u * 2 - 1; return [cx + t * a * 1.02, ey - 0.05 + 0.035 * t * t * happy + (happy < 0 ? 0.03 : 0) + (v - 0.5) * 0.03, 0.008]; });
      } else {
        const topK = lerp(0.25, 1, open);
        const sy = (s) => (s > 0 ? s * topK : s * 0.86) * eb;                    // lid comes down from the top; flatter underneath
        e.white.set((u, v) => { const t = u * Math.PI * 2; return [cx + Math.cos(t) * a * v, ey + sy(Math.sin(t)) * v, 0.005]; });
        const ix = cx + gx * 0.035 - sx * 0.012, iy = ey - 0.004 + gy * 0.025;
        e.iris.set(disc(ix, iy, 0.088, 0.088, 0.008)); e.pupil.set(disc(ix, iy, 0.052, 0.052, 0.011)); e.glint.set(disc(ix - 0.034, iy + 0.036, 0.022, 0.022, 0.014));
        e.top.set((u, v) => { const t = Math.PI * (1.04 - 1.08 * u), o = (v - 0.5) * 0.036; return [cx + Math.cos(t) * (a * 1.02 + o), ey + sy(Math.max(Math.sin(t), -0.2)) + Math.sin(t) * o + 0.004, 0.017]; });
        e.low.set((u, v) => { const t = -Math.PI * (0.2 + 0.6 * u), o = (v - 0.5) * 0.015; return [cx + Math.cos(t) * (a + o), ey + sy(Math.sin(t)) + Math.sin(t) * o, 0.017]; });
      }
      const side = sx < 0 ? 'Right' : 'Left';
      const lift = b('browInnerUp') * 0.6 + b('browOuterUp' + side) * 0.4 - b('browDown' + side) * 0.6;
      e.brow.set((u, v) => {
        const x = sx * (0.085 + 0.32 * u);
        const y = -0.035 + 0.085 * Math.sin(Math.PI * (0.12 + 0.7 * u)) - 0.05 * u * u + lift * 0.06 - Math.max(0, -lift) * 0.03 * (1 - u);
        const th = 0.012 + 0.036 * Math.sin(Math.PI * Math.min(1, 0.25 + u * 0.95)) * (1 - 0.55 * u);
        return [x, y + (v - 0.5) * 2 * th, 0.008];
      });
    }

    // mouth
    const m = this.mouth, my = MOUTH_Y, op = clamp(b('jawOpen') * 1.3 - 0.05 + b('mouthFunnel') * 0.2, 0, 1), tg = clamp(b('tongueOut'), 0, 1);
    const mw = clamp(0.2 + smile * 0.04 - b('mouthPucker') * 0.08, 0.08, 0.26), up = 0.028 + smile * 0.035;
    const curve = (t, dip) => my + up - (up + dip) * (1 - t * t);                 // corners up, middle down by `dip`
    const open = op >= 0.1, h = 0.05 + op * 0.2;
    m.line.mesh.visible = m.lip.mesh.visible = !open;
    for (const k of ['inner', 'teeth', 'tongue', 'top', 'bot']) m[k].mesh.visible = open;
    if (!open) m.line.set((u, v) => { const t = u * 2 - 1; return [t * mw, curve(t, 0.022) + (v - 0.5) * 0.024, 0.006]; });
    else {
      m.inner.set((u, v) => { const t = u * 2 - 1; return [t * mw, lerp(curve(t, 0), curve(t, h), v), 0.005]; });
      m.teeth.set((u, v) => { const t = u * 2 - 1, y0 = curve(t, 0); return [t * mw, lerp(y0, Math.max(curve(t, h), y0 - 0.04), v), 0.008]; });
      m.tongue.set((u, v) => { const t = (u * 2 - 1) * 0.65, yb = curve(t, h); return [t * mw, yb + v * h * 0.5 * (1 - (t / 0.65) ** 2), 0.008]; });
      m.top.set((u, v) => { const t = u * 2 - 1; return [t * mw * 1.02, curve(t, 0) + (v - 0.5) * 0.022, 0.011]; });
      m.bot.set((u, v) => { const t = u * 2 - 1; return [t * mw * 1.02, curve(t, h) + (v - 0.5) * 0.022, 0.011]; });
    }
    m.tick.forEach((s, i) => { // smile ticks at the corners
      const sx = i ? 1 : -1, A = [sx * (mw - 0.012), my + up - 0.012], B = [sx * (mw + 0.024), my + up + 0.012], C = [sx * (mw + 0.03), my + up + 0.05];
      s.set((u, v) => { const k = 1 - u, x = k * k * A[0] + 2 * k * u * B[0] + u * u * C[0], y = k * k * A[1] + 2 * k * u * B[1] + u * u * C[1]; return [x + (v - 0.5) * 0.017, y, 0.006]; });
    });
    const T = this.tongueOut; T.visible = tg > 0.15;
    if (T.visible) {
      const y = my - (open ? h * 0.75 : 0.02) - 0.1 * tg;
      T.position.set(0, y, this.hm.z(0, y) + 0.012); T.rotation.x = 0.35; T.scale.set(1, 0.45 + 0.55 * tg, 1);
    }
  }

  clear() { this.renderer.clear(); }
}
