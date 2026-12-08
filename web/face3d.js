// Airbender Arrow — 3D anime face — v1.10.0 — 2026-12-07
// An original toon-shaded 3D anime head (three.js) placed over the person's head.
// Pose comes from the face landmarks (position, size, full 3D rotation); expressions come from
// MediaPipe's face blendshapes (blinks, eye direction, brows, jaw, smile, pucker).
// Head units: 1 = face width (cheek to cheek); origin = middle of the skull; +X picture right,
// +Y up, +Z toward the camera.
import * as THREE from './vendor/three.module.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toonRamp() {
  const d = new Uint8Array([0, 255, 255, 255]); // cel look: shadow only where the surface faces well away
  const t = new THREE.DataTexture(d, 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// Round cartoon head, airbender-cartoon proportions: big ball skull, full cheeks, soft rounded jaw.
// (Not a teardrop: the jaw only narrows near the very bottom.)
function headGeometry() {
  const g = new THREE.SphereGeometry(0.6, 72, 56);
  const p = g.attributes.position;
  const ss = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y >= 0) { x *= 0.99; y *= 1.14; z *= 0.97; }                        // tall cranium (target head is taller than wide)
    else {
      const k = Math.min(1, -y / 0.6), r = Math.sqrt(Math.max(1 - k * k, 1e-4));
      const full = Math.min(1.6, Math.pow(1 - Math.pow(k, 2.7), 1 / 2.7) / r); // superellipse: cheeks stay wide
      const back = ss(0, 0.3, -z / 0.6);                                       // 0 front .. 1 back of skull
      x *= 0.99 * full * (1 - 0.32 * ss(0.3, 1, k));                           // tapered jaw from the front
      z *= z > 0 ? full : 1 - 0.3 * ss(0.3, 1, k);                             // chin as full as the cheeks; rear underside pulled in
      y *= 1.24 - 0.24 * back * k;                                             // face long at the front, short at the back
    }
    if (z > 0) { // face relief: brow ridge, eye plane set back, muzzle, chin
      const G = (v, c, sg) => Math.exp(-(((v - c) / sg) ** 2)), cx = (sg) => Math.exp(-((x / sg) ** 2));
      z += ss(0, 0.25, z) * (0.03 * G(y, 0.02, 0.08) * cx(0.35) - 0.035 * G(y, -0.15, 0.1) * cx(0.42)
                           + 0.035 * G(y, -0.47, 0.13) * cx(0.3) + 0.06 * G(y, -0.68, 0.08) * cx(0.2));
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// front surface depth of a mesh at (x, y): features are placed on the real surface
const ray = new THREE.Raycaster();
function surf(mesh, x, y) {
  ray.set(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
  const h = ray.intersectObject(mesh, false)[0];
  return h ? h.point.z : 0;
}

function irisTexture(col) {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = c.getContext('2d');
  g.fillStyle = col; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.fillStyle = shade(col, 0.35); g.beginPath(); g.arc(128, 128, 126, Math.PI * 1.05, Math.PI * 1.95); g.fill(); // lid shadow on top
  g.fillStyle = '#120c0a'; g.beginPath(); g.arc(128, 128, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(88, 84, 15, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1d1512'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// blue arrow painted onto the head's sphere UV map (front meridian u = 0.25, back u = 0.75)
function arrowTexture(S) {
  const W = 2048, H = 1024;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  g.fillStyle = '#6f8da5'; // the cartoon's muted steel blue
  const row = (theta) => (theta / Math.PI) * H;           // v from the top
  const halfU = (hw, theta) => (hw / (2 * Math.PI * Math.max(Math.sin(theta), 0.03))) * W;
  const hw = 0.08 * S.width / 0.6;                         // shaft half width (radians on the sphere)
  const tip = (92 - S.lift * 12) * Math.PI / 180, base = tip - (0.22 * S.headLength) / 0.6; // tip between the brows
  const headHalf = 0.33 * S.head / 0.6;
  const band = (u, t0, t1, w) => {                        // a strip along a meridian
    g.beginPath();
    for (let t = t0; t <= t1; t += 0.01) g.lineTo(u * W - halfU(w, t), row(t));
    for (let t = t1; t >= t0; t -= 0.01) g.lineTo(u * W + halfU(w, t), row(t));
    g.closePath(); g.fill();
  };
  band(0.25, 0.0, base, hw);                              // front: crown to arrowhead
  band(0.75, 0.0, 130 * Math.PI / 180, hw);    // back: crown down the back of the head
  g.beginPath();                                          // arrowhead
  g.moveTo(0.25 * W - halfU(headHalf, base), row(base));
  g.lineTo(0.25 * W + halfU(headHalf, base), row(base));
  g.lineTo(0.25 * W, row(tip));
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Face3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false });
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, -1e5, 1e5);
    this.scene.add(new THREE.AmbientLight(0xffffff, 2.51));
    const sun = new THREE.DirectionalLight(0xffffff, 0.63); sun.position.set(0.55, 0.6, 1.0); this.scene.add(sun);
    this.ramp = toonRamp();
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.body = new THREE.Group(); this.scene.add(this.body); // clothes: follow the head's place, not its tilt
    this.key = '';
    this.pose = null;
  }

  // (re)build the character when its look changes
  build(S, skinHex, eyeHex) {
    const key = [S.animeHair, S.hairColor, skinHex, eyeHex, S.arrow, S.color, S.width, S.head, S.headLength, S.lift, S.tail, S.animeLine].join('|');
    if (key === this.key) return;
    this.key = key;
    this.root.clear(); this.body.clear();
    const toon = (color, side = THREE.FrontSide) => new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, side });
    // constant-width outline: the back faces pushed out along the normals
    const inkMat = (wd) => {
      const m = new THREE.MeshBasicMaterial({ color: 0x11110e, side: THREE.BackSide });
      m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${wd.toFixed(4)};`); };
      return m;
    };
    const outlined = (mesh, wd = 0.022) => { mesh.add(new THREE.Mesh(mesh.geometry, inkMat(wd * S.animeLine))); return mesh; };
    // the cartoon's tan skin; the camera sample only nudges it
    const skinCol = '#' + new THREE.Color(skinHex).lerp(new THREE.Color('#e4b37f'), 0.7).getHexString();
    const skin = toon(skinCol), hair = toon(S.hairColor), shadowSkin = toon('#ca8f5c');
    this.skinMat = skin;
    const dark = new THREE.MeshBasicMaterial({ color: 0x1d1512, side: THREE.DoubleSide });
    const flatShadow = new THREE.MeshBasicMaterial({ color: 0xc98a5c });

    // head
    const headGeo = headGeometry();
    const probe = new THREE.Mesh(headGeo); // for surface depth (not in the scene)
    const at = (x, y, out = 0) => new THREE.Vector3(x, y, surf(probe, x, y) + out);
    const head = outlined(new THREE.Mesh(headGeo, skin));
    this.root.add(head);
    this.glowDecal = null;
    if (S.animeHair === 'bald') { // the airbender look always carries the arrow (flat colour, no shading)
      const tex = arrowTexture(S);
      const decal = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      decal.scale.setScalar(1.003); head.add(decal);
      // "Avatar state": the same arrow again, added on top as light (setGlow)
      this.glowDecal = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ map: tex, color: 0xd8f4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.glowDecal.scale.setScalar(1.006); head.add(this.glowDecal);
    }
    // ears: big flaps turned forward, brow to nose level, with an inner bowl and a "C" ridge
    for (const sx of [-1, 1]) {
      const earG = new THREE.Group();
      earG.position.set(sx * 0.66, -0.17, -0.04); earG.rotation.set(0, sx * 0.75, -sx * 0.12); head.add(earG);
      const shell = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 18), skin), 0.03);
      shell.scale.set(0.75, 1.15, 0.3); earG.add(shell);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), shadowSkin);
      bowl.scale.set(0.5, 0.8, 0.32); bowl.position.set(sx * 0.02, -0.01, 0.006); earG.add(bowl);
    }
    // nose: bump that sticks out, ink line down its side curling under the tip, nostril, shadow under it
    const nose = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), skin), 0.012);
    nose.scale.set(0.85, 0.75, 1.3); nose.position.copy(at(0, -0.36, -0.035)); head.add(nose);
    const hook = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.045, 0.07], [0.058, 0], [0.035, -0.04], [-0.02, -0.035]]
      .map(([x, y]) => new THREE.Vector3(x, y, 0))), 16, 0.009, 6), dark);
    hook.position.copy(at(0, -0.37, 0.078)); head.add(hook);
    const nostril = new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), dark); nostril.position.copy(at(-0.03, -0.405, 0.06)); head.add(nostril);
    const nshadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), flatShadow);
    nshadow.scale.set(0.075, 0.026, 1); nshadow.position.copy(at(0, -0.445, 0.006)); head.add(nshadow);
    // eyes: wide almond whites, dark brown iris cut by a thick upper lid; each eye a group so it can blink
    this.eyes = [];
    const irisMat = new THREE.MeshBasicMaterial({ map: irisTexture('#5a4034'), transparent: true });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const x = sx * 0.235, y = -0.15;
      g.position.copy(at(x, y, 0.004)); g.rotation.y = sx * 0.42; head.add(g);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), new THREE.MeshBasicMaterial({ color: 0xf1ece0 }));
      white.scale.set(1.25, 1.08, 0.3); g.add(white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.08, 32), irisMat);
      iris.position.set(-sx * 0.012, 0.01, 0.031); g.add(iris);
      const lid = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.021, 8, 32, Math.PI * 0.92), dark);
      lid.rotation.z = Math.PI * 0.04; lid.scale.set(1.27, 1.1, 1); lid.position.z = 0.032; g.add(lid);
      const low = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.007, 6, 24, Math.PI * 0.6), dark);
      low.rotation.z = Math.PI * 1.2; low.scale.set(1.25, 1.08, 1); low.position.z = 0.032; g.add(low);
      // brow: thick tapered stroke, inner end dipping toward the arrow tip
      const bs = new THREE.Shape();
      bs.moveTo(0, -0.012); bs.quadraticCurveTo(0.11, 0.05, 0.25, 0.012);
      bs.quadraticCurveTo(0.11, 0.092, 0, 0.03); bs.closePath();
      const brow = new THREE.Mesh(new THREE.ShapeGeometry(bs, 12), dark);
      brow.scale.x = sx; brow.position.copy(at(sx * 0.1, 0.0, 0.012)); brow.rotation.set(0, sx * 0.3, -sx * 0.06); head.add(brow);
      this.eyes.push({ g, iris, brow, sx, by: brow.position.y - 0.1 });
    }
    // mouth (shape rebuilt every frame from the expression)
    this.mouth = new THREE.Group();
    this.mouth.position.copy(at(0, -0.54, 0.004)); head.add(this.mouth);
    this.mouthInner = new THREE.MeshBasicMaterial({ color: 0x6e1f2e });
    this.mouthLine = new THREE.MeshBasicMaterial({ color: 0x1d1512 });
    this.tongue = new THREE.MeshBasicMaterial({ color: 0xe8737f });
    this.flatShadow = flatShadow;
    const chin = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 6, 16, Math.PI * 0.6), dark); // chin line
    chin.rotation.z = Math.PI * 1.2; chin.position.copy(at(0, -0.64, 0.012)); head.add(chin);
    // clothes (monk style): neck, tall gold collar with a V and two flared points, gold mantle, orange robe.
    // Body units = head units; origin = neck base, about one face-width under the head centre.
    {
      const gold = toon('#deab4f'), goldIn = toon('#9f6c14', THREE.BackSide), robe = toon('#b04a1c');
      const neck = outlined(new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.25, 0.55, 24), shadowSkin));
      neck.position.set(0, 0.32, -0.05); this.body.add(neck);
      // robe: sloping shoulders, then straight down past the bottom of the picture, so Jeff's shirt is covered
      const prof = [[0, 0.12], [0.32, 0.1], [0.7, 0.0], [1.25, -0.2], [1.68, -0.48], [1.9, -0.9], [1.98, -1.6], [2.0, -3.4]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
      const torso = outlined(new THREE.Mesh(new THREE.LatheGeometry(prof, 48), robe));
      torso.scale.set(1, 1, 0.34); torso.position.set(0, -0.08, -0.22); this.body.add(torso);
      for (const sx of [-1, 1]) { // robe folds from the V down and out
        const fold = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.012, 6, 20, 0.7), new THREE.MeshBasicMaterial({ color: 0x9c3d1f }));
        fold.position.set(sx * 0.45, -0.2, 0.44); fold.rotation.z = sx > 0 ? Math.PI * 0.75 : Math.PI * 0.05; this.body.add(fold);
      }
      const mantle = outlined(new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.42), gold));
      mantle.scale.set(0.62, 0.3, 0.5); mantle.position.set(0, -0.04, -0.06); this.body.add(mantle);
      // collar: smooth parametric band, V opening wider at the top, tips flaring out and standing higher
      const N = 64, M = 8, pos = [], idx = [];
      const P = (t, v) => {
        const gap = 0.1 + 0.5 * v, th = gap + t * (Math.PI * 2 - 2 * gap);
        const d = Math.min(th, Math.PI * 2 - th), f = Math.exp(-(((d - gap) / 0.55) ** 2)); // 1 at the V edges
        const r = (0.3 + 0.16 * v) * (1 + 0.22 * f * v);
        return [r * Math.sin(th), v * (0.42 + 0.1 * f), r * Math.cos(th)];
      };
      for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) pos.push(...P(i / N, j / M));
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx); cg.computeVertexNormals();
      const collar = new THREE.Mesh(cg, gold); collar.position.set(0, -0.06, 0.08); this.body.add(collar);
      collar.add(new THREE.Mesh(cg, goldIn));
      const inkLine = (pts) => collar.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 48, 0.014, 6), dark));
      inkLine(Array.from({ length: 33 }, (_, i) => P(i / 32, 1)));
      inkLine(Array.from({ length: 9 }, (_, j) => P(0, j / 8)));
      inkLine(Array.from({ length: 9 }, (_, j) => P(1, j / 8)));
    }
    // hair
    if (S.animeHair === 'spiky') {
      const cap = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.64, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 0.02);
      cap.rotation.x = -0.4; cap.position.set(0, 0.05, -0.05); head.add(cap);
      const spike = (len, r, pos, dir) => {
        const geo = new THREE.ConeGeometry(r, len, 6); geo.translate(0, len / 2, 0); // grows out from its base
        const m = outlined(new THREE.Mesh(geo, hair), 0.015);
        m.position.copy(pos); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); head.add(m);
      };
      // crown and back spikes, sticking well out of the cap
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, el = 0.35 + 0.3 * (i % 2);
        const d = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el) + 0.25, Math.sin(a) * Math.cos(el) - 0.45);
        spike(0.42, 0.14, d.clone().normalize().multiplyScalar(0.52), d);
      }
      // bangs: a fringe of points hanging over the forehead
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.085;
        const pos = new THREE.Vector3(x, 0.42 - Math.abs(i) * 0.02, surf(probe, x, 0.42) + 0.04);
        spike(0.3 - Math.abs(i) * 0.015, 0.075, pos, new THREE.Vector3(x * 0.8, -1, 0.5));
      }
      // side locks over the ears
      for (const sx of [-1, 1]) {
        spike(0.34, 0.1, new THREE.Vector3(sx * 0.55, 0.25, 0.08), new THREE.Vector3(sx * 0.25, -1, 0.15));
        spike(0.3, 0.09, new THREE.Vector3(sx * 0.52, 0.3, -0.14), new THREE.Vector3(sx * 0.35, -1, -0.1));
      }    } else if (S.animeHair === 'short') {
      const cap = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.635, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.5), hair), 0.02);
      cap.rotation.x = -0.25; cap.position.set(0, 0.05, -0.03); head.add(cap);
    }
  }

  // landmarks (normalised) -> head pose in picture pixels; blend = { name: score }
  update(lms, blend, W, H, S, skinRgb, eyeHex, mat) {
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.left = 0; this.camera.right = W; this.camera.top = 0; this.camera.bottom = -H;
      this.camera.updateProjectionMatrix();
    }
    const skinHex = '#' + skinRgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
    this.build(S, skinHex, eyeHex);

    const P = (i) => new THREE.Vector3(lms[i].x * W, -lms[i].y * H, -lms[i].z * W);
    const L = P(234), R = P(454), top = P(10), chin = P(152), mid = P(168);
    const w = L.distanceTo(R);
    const xr = R.clone().sub(L).normalize();
    const up = top.clone().sub(chin);
    const yu = up.sub(xr.clone().multiplyScalar(up.dot(xr))).normalize();
    const zf = new THREE.Vector3().crossVectors(xr, yu).normalize();
    const m = new THREE.Matrix4().makeBasis(xr, yu, zf);
    const q = new THREE.Quaternion().setFromRotationMatrix(m);
    // MediaPipe's head-pose matrix turns far more truly than the cheek points (their depth is squashed)
    if (mat) { const r = new THREE.Matrix4().fromArray(mat).extractRotation(new THREE.Matrix4().fromArray(mat)); q.setFromRotationMatrix(r); }
    this.debug = { lmYaw: Math.asin(clamp(-zf.x, -1, 1)) * 57.3, matYaw: mat ? new THREE.Euler().setFromQuaternion(q, 'YXZ').y * 57.3 : null };
    const size = w * S.animeSize;
    const zq = new THREE.Vector3(0, 0, 1).applyQuaternion(q), yq = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const center = mid.clone().sub(zq.multiplyScalar(0.45 * w)).add(yq.multiplyScalar(0.06 * w));
    if (!this.pose) this.pose = { q, center, size };
    else {
      this.pose.q.slerp(q, 0.5);
      this.pose.center.lerp(center, 0.5);
      this.pose.size += 0.3 * (size - this.pose.size);
    }
    this.applyPose();
    this.expressions(blend);
    this.renderer.render(this.scene, this.camera);
    this.anchors = this.screenAnchors(W, H);
  }

  // where the eyes are on screen, for the effects layer (glow); the arrow glows inside the model (setGlow)
  screenAnchors(W, H) {
    if (!this.eyes?.length) return null;
    const v = new THREE.Vector3();
    const pts = this.eyes.map((e) => { e.iris.getWorldPosition(v).project(this.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
    const r = pts.length > 1 ? Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) * 0.32 : 20;
    this.mouth.getWorldPosition(v).project(this.camera);
    return { mouth: [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H], eyes: pts.map(([x, y]) => ({ x, y, r })), arrow: null, arrowDone: !!this.glowDecal };
  }
  setGlow(v) { if (this.glowDecal) this.glowDecal.material.opacity = v * 1.1; }

  applyPose() {
    this.root.position.copy(this.pose.center);
    this.root.quaternion.copy(this.pose.q);
    this.root.scale.setScalar(this.pose.size);
    // clothes: under the head, upright, turning a third as much as the head
    const yaw = new THREE.Euler().setFromQuaternion(this.pose.q, 'YXZ').y;
    this.body.position.set(this.pose.center.x, this.pose.center.y - 1.02 * this.pose.size, this.pose.center.z - 0.15 * this.pose.size);
    this.body.rotation.set(0, yaw * 0.35, 0);
    this.body.scale.setScalar(this.pose.size);

  }

  expressions(blend) {
    const b = (n) => blend?.[n] ?? 0;
    for (const e of this.eyes) {
      // picture-left eye (sx -1) is the person's right eye when the picture is not mirrored
      const blink = e.sx < 0 ? b('eyeBlinkRight') : b('eyeBlinkLeft');
      const open = clamp(1 - (blink - 0.15) / 0.55, 0.06, 1);
      e.g.scale.y = open;
      const gx = (b('eyeLookOutLeft') - b('eyeLookInLeft') + b('eyeLookInRight') - b('eyeLookOutRight')) / 2;
      const gy = (b('eyeLookUpLeft') + b('eyeLookUpRight') - b('eyeLookDownLeft') - b('eyeLookDownRight')) / 2;
      e.iris.position.x = -e.sx * 0.012 + clamp(gx, -1, 1) * 0.03;
      e.iris.position.y = 0.01 + clamp(gy, -1, 1) * 0.025;
      const browUp = b('browInnerUp') * 0.6 + (e.sx < 0 ? b('browOuterUpRight') : b('browOuterUpLeft')) * 0.4;
      const browDown = e.sx < 0 ? b('browDownRight') : b('browDownLeft');
      e.brow.position.y = e.by + 0.1 + browUp * 0.06 - browDown * 0.03;
    }
    this.mouthShape(b('jawOpen'), (b('mouthSmileLeft') + b('mouthSmileRight')) / 2, b('mouthPucker'), b('mouthFunnel'), b('tongueOut'));
  }

  // Model studio: the character on its own at a set angle (no camera, no tracking).
  studio(S, skinHex, eyeHex, W, H, yawDeg, pitchDeg, blend = {}) {
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.left = 0; this.camera.right = W; this.camera.top = 0; this.camera.bottom = -H;
      this.camera.updateProjectionMatrix();
    }
    this.build(S, skinHex, eyeHex);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchDeg / 57.3, yawDeg / 57.3, 0, 'YXZ'));
    this.pose = { q, center: new THREE.Vector3(W / 2, -H * 0.4, 0), size: H * 0.36 };
    this.applyPose();
    this.expressions(blend);
    this.renderer.render(this.scene, this.camera);
  }

  mouthShape(jaw, smile, pucker, funnel, tongue = 0) {
    const old = this.mouth.children.slice(); this.mouth.clear();
    for (const o of old) o.geometry.dispose();
    const w = clamp(0.17 + smile * 0.05 - pucker * 0.07, 0.05, 0.23);
    const lift = 0.03 + smile * 0.035;
    const h = Math.max(clamp(jaw * 0.2 + funnel * 0.05, 0, 0.18), tongue > 0.1 ? 0.06 : 0);
    const zb = (x) => -x * x / 1.1; // follow the head's curve
    const tube = (a, c, b, r) => new THREE.Mesh(new THREE.TubeGeometry(
      new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3(...c), new THREE.Vector3(...b)), 20, r, 6), this.mouthLine);
    const bend = (m) => { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + zb(p.getX(i))); return m; };
    if (h < 0.015) {
      const l2 = 0.05 + smile * 0.035;
      this.mouth.add(tube([-w, l2, zb(w)], [0, -0.07, -zb(w)], [w, l2, zb(w)], 0.011)); // smile line
      for (const sx of [-1, 1]) // cheek ticks at the corners
        this.mouth.add(tube([sx * (w - 0.01), l2 - 0.012, zb(w)], [sx * (w + 0.03), l2, zb(w + 0.03)], [sx * (w + 0.028), l2 + 0.045, zb(w + 0.03)], 0.008));
      const lip = new THREE.Mesh(new THREE.CircleGeometry(1, 20), this.flatShadow); // lower-lip shadow
      lip.scale.set(0.05, 0.014, 1); lip.position.set(0, -0.075, 0.003); this.mouth.add(lip);
      return;
    }
    const s = new THREE.Shape();
    s.moveTo(-w, lift); s.quadraticCurveTo(0, 0.012, w, lift);
    s.quadraticCurveTo(w * 0.9, -h, 0, -h); s.quadraticCurveTo(-w * 0.9, -h, -w, lift);
    this.mouth.add(bend(new THREE.Mesh(new THREE.ShapeGeometry(s, 16), this.mouthInner)));
    const t = new THREE.Mesh(new THREE.CircleGeometry(1, 24), this.tongue);
    t.scale.set(w * 0.6, h * 0.35, 1); t.position.set(0, -h * 0.85, 0.002); this.mouth.add(t);
    const edge = new THREE.Shape();
    edge.moveTo(-w * 1.05, lift + 0.006); edge.quadraticCurveTo(0, 0.02, w * 1.05, lift + 0.006);
    edge.quadraticCurveTo(0, 0.004, -w * 1.05, lift + 0.006);
    const e = bend(new THREE.Mesh(new THREE.ShapeGeometry(edge, 16), this.mouthLine)); e.position.z = 0.003; this.mouth.add(e);
    if (tongue > 0.1) { // tongue out: a rounded pink tongue hanging over the lower lip, toward the camera
      const tg = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), this.tongue);
      const len = 0.05 + tongue * 0.09;
      tg.scale.set(0.075, len, 0.045); tg.position.set(0, -h * 0.7 - len * 0.55, 0.035 + tongue * 0.03); tg.rotation.x = -0.5;
      this.mouth.add(tg);
      const groove = tube([0, -h * 0.6, 0.08 + tongue * 0.02], [0, -h * 0.7 - len * 0.5, 0.09 + tongue * 0.03], [0, -h * 0.7 - len * 0.9, 0.07 + tongue * 0.03], 0.004);
      this.mouth.add(groove);
    }
  }

  clear() { this.renderer.clear(); }
}

function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(1 - k); return '#' + c.getHexString(); }
function tint(hex, k) { const c = new THREE.Color(hex); c.lerp(new THREE.Color(0xffffff), k); return '#' + c.getHexString(); }
function shadeHex(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); }
