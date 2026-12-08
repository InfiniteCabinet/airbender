// Airbender Arrow — 3D anime face — v1.7.0 — 2026-12-07
// An original toon-shaded 3D anime head (three.js) placed over the person's head.
// Pose comes from the face landmarks (position, size, full 3D rotation); expressions come from
// MediaPipe's face blendshapes (blinks, eye direction, brows, jaw, smile, pucker).
// Head units: 1 = face width (cheek to cheek); origin = middle of the skull; +X picture right,
// +Y up, +Z toward the camera.
import * as THREE from './vendor/three.module.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function toonRamp() {
  const d = new Uint8Array([90, 170, 255]);
  const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// sphere bent into an anime head: round skull, tapered cheeks, small pointed chin
function headGeometry() {
  const g = new THREE.SphereGeometry(0.6, 64, 48);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (y < 0) {
      const k = Math.pow(Math.min(1, -y / 0.6), 1.4);
      x *= 1 - 0.42 * k; z *= 1 - 0.3 * k; y *= 1.32;
    } else y *= 1.05;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// point on the front of the head surface (approximate) for placing features
function frontZ(x, y) {
  const yy = y < 0 ? y / 1.32 : y / 1.05;
  const k = y < 0 ? Math.pow(Math.min(1, -yy / 0.6), 1.4) : 0;
  const xs = x / (1 - 0.42 * k || 1);
  const zz = Math.sqrt(Math.max(0, 0.36 - xs * xs - yy * yy));
  return zz * (1 - 0.3 * k);
}

function irisTexture(col) {
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, shade(col, 0.45)); grd.addColorStop(0.55, col); grd.addColorStop(1, tint(col, 0.5));
  g.fillStyle = grd; g.beginPath(); g.arc(128, 128, 126, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#140c10'; g.beginPath(); g.ellipse(128, 136, 50, 64, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(84, 78, 36, 42, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(170, 182, 16, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#2a1e22'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.stroke();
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
  const tip = (78 - S.lift * 12) * Math.PI / 180, base = tip - (0.16 * S.headLength) / 0.6;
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
      o.scale.setScalar(k + 0.02 * (S.animeLine - 1)); mesh.add(o); return mesh;
    };
    const skin = toon(skinHex), hair = toon(S.hairColor);
    this.skinMat = skin;

    // head
    const headGeo = headGeometry();
    const head = outlined(new THREE.Mesh(headGeo, skin));
    this.root.add(head);
    if (S.animeHair === 'bald' && S.arrow) {
      const decal = new THREE.Mesh(headGeo, new THREE.MeshToonMaterial({ map: arrowTexture(S), transparent: true, gradientMap: this.ramp, depthWrite: false }));
      decal.scale.setScalar(1.003); head.add(decal);
    }
    // ears
    for (const sx of [-1, 1]) {
      const ear = outlined(new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16), skin), 1.08);
      ear.scale.set(0.45, 1.25, 0.8); ear.position.set(sx * 0.58, -0.04, -0.02); head.add(ear);
    }
    // nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.06, 12), toon(shadeHex(skinHex, 0.9)));
    nose.rotation.x = Math.PI / 2; nose.position.set(0, -0.23, frontZ(0, -0.23) + 0.02); head.add(nose);
    // blush
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CircleGeometry(0.07, 24), new THREE.MeshBasicMaterial({ color: 0xff6e82, transparent: true, opacity: 0.3, depthWrite: false }));
      const x = sx * 0.27, y = -0.24;
      b.scale.set(1.2, 0.55, 1); b.position.set(x, y, frontZ(x, y) + 0.004); b.rotation.y = sx * 0.45; head.add(b);
    }
    // eyes: white + iris disc + lash line, each eye in its own group so it can blink
    this.eyes = [];
    const irisMat = new THREE.MeshBasicMaterial({ map: irisTexture(eyeHex), transparent: true });
    for (const sx of [-1, 1]) {
      const g = new THREE.Group();
      const x = sx * 0.185, y = -0.06;
      g.position.set(x, y, frontZ(x, y) - 0.012); g.rotation.y = sx * 0.3; head.add(g);
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.1, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      white.scale.set(1.12, 1.45, 0.35); g.add(white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.092, 32), irisMat);
      iris.position.z = 0.036; g.add(iris);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 32, Math.PI * 0.95), new THREE.MeshBasicMaterial({ color: 0x2a1e22 }));
      lash.rotation.z = Math.PI * 0.025; lash.scale.set(1.13, 1.42, 1); lash.position.z = 0.02; g.add(lash);
      const flick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.014, 0.01), lash.material);
      flick.position.set(sx * 0.12, 0.05, 0.02); flick.rotation.z = sx * 0.6; g.add(flick);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.02), new THREE.MeshBasicMaterial({ color: S.hairColor === '#ffffff' ? 0x2a1e22 : shadeHex(S.hairColor, 0.6) }));
      brow.position.set(x, 0.15, frontZ(x, 0.15) + 0.01); brow.rotation.set(0, sx * 0.32, -sx * 0.12); head.add(brow);
      this.eyes.push({ g, iris, brow, sx, by: 0.15 });
    }
    // mouth (shape rebuilt every frame from the expression)
    this.mouth = new THREE.Group();
    this.mouth.position.set(0, -0.38, frontZ(0, -0.38) + 0.004); head.add(this.mouth);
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
        const pos = new THREE.Vector3(x, 0.42 - Math.abs(i) * 0.02, frontZ(x, 0.42) + 0.04);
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
  update(lms, blend, W, H, S, skinRgb, eyeHex) {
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
    const size = w * S.animeSize;
    const center = mid.clone().sub(zf.clone().multiplyScalar(0.45 * w)).add(yu.clone().multiplyScalar(0.06 * w));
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
      e.brow.position.y = e.by + browUp * 0.06 - browDown * 0.03;
    }
    this.mouthShape(b('jawOpen'), (b('mouthSmileLeft') + b('mouthSmileRight')) / 2, b('mouthPucker'), b('mouthFunnel'));
    this.renderer.render(this.scene, this.camera);
  }

  mouthShape(jaw, smile, pucker, funnel) {
    const old = this.mouth.children.slice(); this.mouth.clear();
    for (const o of old) o.geometry.dispose();
    const w = clamp(0.085 + smile * 0.06 - pucker * 0.04, 0.035, 0.16);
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
