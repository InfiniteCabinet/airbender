// Airbender Arrow — 3D anime face — v1.8.0 — 2026-12-07
// An original toon-shaded 3D anime head (three.js) placed over the person's head.
// Pose comes from the face landmarks (position, size, full 3D rotation); expressions come from
// MediaPipe's face blendshapes (blinks, eye direction, brows, jaw, smile, pucker).
// Head units: 1 = face width (cheek to cheek); origin = middle of the skull; +X picture right,
// +Y up, +Z toward the camera.
import * as THREE from './vendor/three.module.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toonRamp() {
  const d = new Uint8Array([150, 255, 255]); // cel look: one shadow tone
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// Round cartoon head, airbender-cartoon proportions: big ball skull, full cheeks, soft rounded jaw.
// (Not a teardrop: the jaw only narrows near the very bottom.)
function headGeometry() {
  const g = new THREE.SphereGeometry(0.6, 72, 56);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i) * 1.04, y = p.getY(i), z = p.getZ(i);
    if (y < 0) {
      const k = Math.min(1, -y / 0.6), jaw = Math.pow(k, 2.2);
      x *= 1 - 0.3 * jaw; z *= 1 - 0.12 * jaw;
      if (z > 0) z *= 1 + 0.06 * Math.sin(k * Math.PI); // fuller cheeks
      y *= 1.1 + 0.08 * k;                                // face a little longer than the skull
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
  g.fillStyle = '#16100f'; g.beginPath(); g.arc(128, 132, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(92, 88, 22, 26, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2a1e22'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 120, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// blue arrow painted onto the head's sphere UV map (front meridian u = 0.25, back u = 0.75)
function arrowTexture(S) {
  const W = 2048, H = 1024;
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d');
  g.fillStyle = S.color;
  const row = (theta) => (theta / Math.PI) * H;           // v from the top
  const halfU = (hw, theta) => (hw / (2 * Math.PI * Math.max(Math.sin(theta), 0.08))) * W;
  const hw = 0.055 * S.width / 0.6;                       // shaft half width (radians on the sphere)
  const tip = (88 - S.lift * 12) * Math.PI / 180, base = tip - (0.16 * S.headLength) / 0.6;
  const headHalf = 0.2 * S.head / 0.6;
  const band = (u, t0, t1, w) => {                        // a strip along a meridian
    g.beginPath();
    for (let t = t0; t <= t1; t += 0.01) g.lineTo(u * W - halfU(w, t), row(t));
    for (let t = t1; t >= t0; t -= 0.01) g.lineTo(u * W + halfU(w, t), row(t));
    g.closePath(); g.fill();
  };
  band(0.25, 0.0, base, hw);                              // front: crown to arrowhead
  band(0.75, 0.0, (100 * S.tail * Math.PI) / 180, hw);    // back: crown down the back of the head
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
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.4, 0.8, 1); this.scene.add(sun);
    this.ramp = toonRamp();
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.key = '';
    this.pose = null;
  }

  // (re)build the character when its look changes
  build(S, skinHex, eyeHex) {
    const key = [S.animeHair, S.hairColor, skinHex, eyeHex, S.arrow, S.color, S.width, S.head, S.headLength, S.lift, S.tail, S.animeLine].join('|');
    if (key === this.key) return;
    this.key = key;
    this.root.clear();
    const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: this.ramp });
    const ink = new THREE.MeshBasicMaterial({ color: 0x2a1e22, side: THREE.BackSide });
    const outlined = (mesh, k = 1.03) => {
      const o = new THREE.Mesh(mesh.geometry, ink);
      o.scale.setScalar(k - 0.012 + 0.02 * (S.animeLine - 1)); // thin cartoon line
      mesh.add(o); return mesh;
    };
    const skin = toon(skinHex), hair = toon(S.hairColor);
    this.skinMat = skin;

    // head
    const headGeo = headGeometry();
    const probe = new THREE.Mesh(headGeo); // for surface depth (not in the scene)
    const at = (x, y, out = 0) => new THREE.Vector3(x, y, surf(probe, x, y) + out);
    const head = outlined(new THREE.Mesh(headGeo, skin));
    this.root.add(head);
    if (S.animeHair === 'bald') { // the airbender look always carries the arrow
      const decal = new THREE.Mesh(headGeo, new THREE.MeshToonMaterial({ map: arrowTexture(S), transparent: true, gradientMap: this.ramp, depthWrite: false }));
      decal.scale.setScalar(1.003); head.add(decal);
    }
    const dark = new THREE.MeshBasicMaterial({ color: 0x2a1e22 });
    // ears: big and round, sticking out at eye-to-nose height
    for (const sx of [-1, 1]) {
      const ear = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 18), skin), 1.06);
      ear.scale.set(0.42, 1, 0.72); ear.position.set(sx * 0.66, -0.14, -0.05); ear.rotation.y = sx * 0.55; head.add(ear);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), toon(shadeHex(skinHex, 0.8)));
      inner.scale.set(0.18, 0.62, 0.42); inner.position.set(sx * 0.045, -0.01, 0.03); ear.add(inner);
    }
    // nose: a small rounded bump
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 20, 14), skin);
    nose.scale.set(1, 0.75, 0.9); nose.position.copy(at(0, -0.24, -0.012)); head.add(nose);
    // eyes: flat cartoon eyes (white, big iris, thick upper lid); each in a group so it can blink
    this.eyes = [];
    const irisMat = new THREE.MeshBasicMaterial({ map: irisTexture(eyeHex), transparent: true });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const x = sx * 0.2, y = -0.08;
      g.position.copy(at(x, y, -0.012)); g.rotation.y = sx * 0.32; head.add(g);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      white.scale.set(1.05, 1.25, 0.25); g.add(white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.08, 32), irisMat);
      iris.position.z = 0.027; g.add(iris);
      const lid = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 8, 32, Math.PI * 0.8), dark);
      lid.rotation.z = Math.PI * 0.1; lid.scale.set(1.04, 1.2, 1); lid.position.z = 0.02; g.add(lid);
      const low = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 24, Math.PI * 0.45), dark);
      low.rotation.z = Math.PI * 1.275; low.scale.set(1.05, 1.23, 1); low.position.z = 0.02; g.add(low);
      // brow: a thin dark arc
      const brow = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 24, Math.PI * 0.55), dark);
      brow.position.copy(at(x, 0.05, 0.004)); brow.rotation.set(0, sx * 0.3, Math.PI * 0.225 - sx * 0.08); brow.scale.set(1, 0.55, 1); head.add(brow);
      this.eyes.push({ g, iris, brow, sx, by: brow.position.y - 0.1 });
    }
    { // nose line: a small dark hook under the bump, as the cartoon draws it
      const n = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16, Math.PI * 0.7), dark);
      n.rotation.z = Math.PI * 1.15; n.position.copy(at(0.012, -0.255, 0.02)); head.add(n);
    }
    // mouth (shape rebuilt every frame from the expression)
    this.mouth = new THREE.Group();
    this.mouth.position.copy(at(0, -0.42, 0.004)); head.add(this.mouth);
    this.mouthInner = new THREE.MeshBasicMaterial({ color: 0x6e1f2e });
    this.mouthLine = new THREE.MeshBasicMaterial({ color: 0x2a1e22 });
    this.tongue = new THREE.MeshBasicMaterial({ color: 0xe8737f });
    // hair
    if (S.animeHair === 'spiky') {
      const cap = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.64, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), hair), 1.025);
      cap.rotation.x = -0.4; cap.position.set(0, 0.05, -0.05); head.add(cap);
      const spike = (len, r, pos, dir) => {
        const geo = new THREE.ConeGeometry(r, len, 6); geo.translate(0, len / 2, 0); // grows out from its base
        const m = outlined(new THREE.Mesh(geo, hair), 1.06);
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
      const cap = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.635, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.5), hair), 1.025);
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
    this.root.position.copy(this.pose.center);
    this.root.quaternion.copy(this.pose.q);
    this.root.scale.setScalar(this.pose.size);

    // expressions
    const b = (n) => blend?.[n] ?? 0;
    for (const e of this.eyes) {
      // picture-left eye (sx -1) is the person's right eye when the picture is not mirrored
      const blink = e.sx < 0 ? b('eyeBlinkRight') : b('eyeBlinkLeft');
      const open = clamp(1 - (blink - 0.15) / 0.55, 0.06, 1);
      e.g.scale.y = open;
      const gx = (b('eyeLookOutLeft') - b('eyeLookInLeft') + b('eyeLookInRight') - b('eyeLookOutRight')) / 2;
      const gy = (b('eyeLookUpLeft') + b('eyeLookUpRight') - b('eyeLookDownLeft') - b('eyeLookDownRight')) / 2;
      e.iris.position.x = clamp(gx, -1, 1) * 0.03;
      e.iris.position.y = clamp(gy, -1, 1) * 0.03 - 0.005;
      const browUp = b('browInnerUp') * 0.6 + (e.sx < 0 ? b('browOuterUpRight') : b('browOuterUpLeft')) * 0.4;
      const browDown = e.sx < 0 ? b('browDownRight') : b('browDownLeft');
      e.brow.position.y = e.by + 0.1 + browUp * 0.06 - browDown * 0.03;
    }
    this.mouthShape(b('jawOpen'), (b('mouthSmileLeft') + b('mouthSmileRight')) / 2, b('mouthPucker'), b('mouthFunnel'));
    this.renderer.render(this.scene, this.camera);
  }

  mouthShape(jaw, smile, pucker, funnel) {
    const old = this.mouth.children.slice(); this.mouth.clear();
    for (const o of old) o.geometry.dispose();
    const w = clamp(0.1 + smile * 0.06 - pucker * 0.04, 0.035, 0.16);
    const lift = smile * 0.03;
    const h = clamp(jaw * 0.2 + funnel * 0.05, 0, 0.18);
    if (h < 0.015) {
      const s = new THREE.Shape();
      s.moveTo(-w, lift); s.quadraticCurveTo(0, -0.025 - lift * 0.5, w, lift);
      s.quadraticCurveTo(0, -0.012 - lift * 0.5, -w, lift);
      this.mouth.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 16), this.mouthLine));
      return;
    }
    const s = new THREE.Shape();
    s.moveTo(-w, lift); s.quadraticCurveTo(0, 0.012, w, lift);
    s.quadraticCurveTo(w * 0.9, -h, 0, -h); s.quadraticCurveTo(-w * 0.9, -h, -w, lift);
    this.mouth.add(new THREE.Mesh(new THREE.ShapeGeometry(s, 16), this.mouthInner));
    const t = new THREE.Mesh(new THREE.CircleGeometry(1, 24), this.tongue);
    t.scale.set(w * 0.6, h * 0.35, 1); t.position.set(0, -h * 0.85, 0.002); this.mouth.add(t);
    const edge = new THREE.Shape();
    edge.moveTo(-w * 1.05, lift + 0.006); edge.quadraticCurveTo(0, 0.02, w * 1.05, lift + 0.006);
    edge.quadraticCurveTo(0, 0.004, -w * 1.05, lift + 0.006);
    const e = new THREE.Mesh(new THREE.ShapeGeometry(edge, 16), this.mouthLine); e.position.z = 0.003; this.mouth.add(e);
  }

  clear() { this.renderer.clear(); }
}

function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(1 - k); return '#' + c.getHexString(); }
function tint(hex, k) { const c = new THREE.Color(hex); c.lerp(new THREE.Color(0xffffff), k); return '#' + c.getHexString(); }
function shadeHex(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); }
