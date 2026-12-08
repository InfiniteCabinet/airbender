// Codex airbender — toon-shaded three.js character for the live avatar and studio.
import * as THREE from '../vendor/three.module.js';

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

function rampTexture() {
  const texture = new THREE.DataTexture(new Uint8Array([45, 45, 205, 255]), 4, 1, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function warmSkin(hex) {
  const source = new THREE.Color(hex || '#e8b07e');
  return '#' + source.lerp(new THREE.Color('#e9b57e'), 0.72).getHexString();
}

const HEAD_PROFILE = [
  [0.015, -0.69], [0.22, -0.68], [0.42, -0.625], [0.56, -0.5], [0.64, -0.29],
  [0.68, -0.02], [0.68, 0.28], [0.62, 0.56], [0.43, 0.75], [0.16, 0.83], [0.01, 0.845],
];

function headRadius(y) {
  for (let i = 1; i < HEAD_PROFILE.length; i++) {
    const [r0, y0] = HEAD_PROFILE[i - 1], [r1, y1] = HEAD_PROFILE[i];
    if (y <= y1) return THREE.MathUtils.lerp(r0, r1, clamp((y - y0) / (y1 - y0)));
  }
  return HEAD_PROFILE.at(-1)[0];
}

function headDepth(x, y, front = true) {
  const r = headRadius(y);
  const z = Math.sqrt(Math.max(0, r * r - x * x));
  if (!front) return -z * 1.02;
  let depth = z * (0.84 + 0.08 * clamp((y + 0.45) / 0.9));
  const bell = (c, w) => Math.exp(-(((y - c) / w) ** 2)) * Math.exp(-((x / 0.42) ** 4));
  depth += 0.025 * bell(0.05, 0.12) + 0.04 * bell(-0.36, 0.14) + 0.025 * bell(-0.58, 0.09);
  return depth;
}

// A tall, smoothly rounded skull with full temples, cheeks, and chin.
function headGeometry() {
  const profile = HEAD_PROFILE.map(([r, y]) => new THREE.Vector2(r, y));
  const geometry = new THREE.LatheGeometry(profile, 48);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Flatten the face plane but retain a full round back and visible crown in profile.
    let zz = z > 0 ? z * (0.84 + 0.08 * clamp((y + 0.45) / 0.9)) : z * 1.02;
    if (z > 0) {
      const bell = (c, w) => Math.exp(-(((y - c) / w) ** 2)) * Math.exp(-((x / 0.42) ** 4));
      zz += 0.025 * bell(0.05, 0.12) + 0.04 * bell(-0.36, 0.14) + 0.025 * bell(-0.58, 0.09);
    }
    p.setXYZ(i, x, y, zz);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function circleTexture(color) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = color; g.beginPath(); g.arc(128, 128, 99, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#17100d'; g.beginPath(); g.arc(128, 136, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(91, 88, 27, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#efc89b'; g.beginPath(); g.ellipse(161, 174, 15, 9, 0, 0, Math.PI * 2); g.fill();
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function foreheadArrowGeometry(S) {
  const shaft = 0.11 * (S.width ?? 1.3), wing = 0.3 * (S.head ?? 1);
  const tip = 0.1 + 0.12 * (S.lift ?? 0.5), base = tip + 0.17 * (S.headLength ?? 1.81);
  const rows = [];
  for (let i = 0; i <= 7; i++) rows.push([THREE.MathUtils.lerp(0.79, base + 0.008, i / 7), shaft]);
  rows.push([base, wing]);
  for (let i = 1; i <= 9; i++) rows.push([THREE.MathUtils.lerp(base, tip, i / 9), wing * (1 - i / 9)]);
  const positions = [], indices = [], columns = 10;
  for (const [y, halfWidth] of rows) {
    for (let j = 0; j <= columns; j++) {
      const x = THREE.MathUtils.lerp(-halfWidth, halfWidth, j / columns);
      positions.push(x, y, headDepth(x, y) + 0.018);
    }
  }
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function crownRibbonGeometry(S) {
  const half = 0.11 * (S.width ?? 1.3), positions = [], indices = [], rows = 32, columns = 8;
  for (let i = 0; i <= rows; i++) {
    const front = i <= 8;
    const t = front ? i / 8 : (i - 8) / (rows - 8);
    for (let j = 0; j <= columns; j++) {
      const x = THREE.MathUtils.lerp(-half, half, j / columns);
      let crownY = 0.845;
      for (let k = HEAD_PROFILE.length - 1; k > 0; k--) {
        const [r0, y0] = HEAD_PROFILE[k - 1], [r1, y1] = HEAD_PROFILE[k];
        if (Math.abs(x) >= r1 && Math.abs(x) <= r0) {
          crownY = THREE.MathUtils.lerp(y1, y0, clamp((Math.abs(x) - r1) / (r0 - r1))); break;
        }
      }
      const y = front ? THREE.MathUtils.lerp(0.775, crownY, t) : THREE.MathUtils.lerp(crownY, -0.46, t);
      const z = headDepth(x, y, front);
      const normal = new THREE.Vector3(x / 0.68, y / 0.845, z / 0.68).normalize().multiplyScalar(0.016);
      positions.push(x + normal.x, y + normal.y, z + normal.z);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      const a = i * (columns + 1) + j, b = a + columns + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

export class Face3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: false });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.OrthographicCamera(0, 1, 0, -1, -100000, 100000);
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xfff3df, 0x5b6c80, 2.35));
    const key = new THREE.DirectionalLight(0xfff4dd, 1.7); key.position.set(-0.8, 1.2, 2); this.scene.add(key);
    this.root = new THREE.Group(); this.body = new THREE.Group();
    this.scene.add(this.body, this.root);
    this.ramp = rampTexture();
    this.modelKey = ''; this.pose = null; this.glow = 0; this.debug = {};
  }

  setGlow(value) {
    this.glow = clamp(value);
    if (this.arrowMat) this.arrowMat.color.set(this.glow > 0.7 ? '#d9f5ff' : '#6f8fb0');
    if (this.irisMat) this.irisMat.color.set(this.glow > 0.7 ? '#d9f5ff' : '#ffffff');
  }

  build(S, skinHex, eyeHex) {
    const key = [skinHex, eyeHex, S.arrow, S.width, S.head, S.headLength, S.lift, S.animeLine].join('|');
    if (key === this.modelKey) return;
    this.modelKey = key; this.root.clear(); this.body.clear();
    const toon = (color, side = THREE.FrontSide) => new THREE.MeshToonMaterial({ color, gradientMap: this.ramp, side });
    const inkMaterial = (amount) => {
      const m = new THREE.MeshBasicMaterial({ color: 0x1c1613, side: THREE.BackSide });
      m.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${amount.toFixed(4)};`); };
      return m;
    };
    const outline = (mesh, amount = 0.018) => {
      mesh.add(new THREE.Mesh(mesh.geometry, inkMaterial(amount * (S.animeLine ?? 1))));
      return mesh;
    };
    const skin = toon(warmSkin(skinHex)), skinShadow = toon('#c98958');
    const ink = new THREE.MeshBasicMaterial({ color: 0x211713, side: THREE.DoubleSide });
    const darkGold = new THREE.MeshBasicMaterial({ color: 0x9a6717, side: THREE.DoubleSide });

    const headGeometryValue = headGeometry();
    const head = outline(new THREE.Mesh(headGeometryValue, skin), 0.02); this.root.add(head);
    const surface = (x, y, extra = 0) => {
      return new THREE.Vector3(x, y, headDepth(x, y) + extra);
    };

    this.arrowMat = new THREE.MeshBasicMaterial({ color: 0x6f8fb0, side: THREE.DoubleSide });
    if (S.arrow !== false) {
      head.add(new THREE.Mesh(foreheadArrowGeometry(S), this.arrowMat));
      head.add(new THREE.Mesh(crownRibbonGeometry(S), this.arrowMat));
    }

    // Ears: thick outer shells, recessed bowls, and actual raised C-ridges.
    for (const side of [-1, 1]) {
      const group = new THREE.Group(); group.position.set(side * 0.69, -0.09, 0); group.rotation.y = side * 0.12; head.add(group);
      const shell = outline(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 18), skin), 0.022);
      shell.scale.set(0.78, 1.35, 0.34); group.add(shell);
      const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), skinShadow);
      bowl.scale.set(0.62, 1.25, 0.28); bowl.position.set(-side * 0.008, -0.004, 0.065); group.add(bowl);
      const c = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 7, 22, Math.PI * 1.38), ink);
      c.scale.set(0.62, 1, 1); c.position.z = 0.105; c.rotation.z = side > 0 ? -1.0 : 2.14; group.add(c);
    }

    // Almond eyes sit into the face, with a heavy upper lid and restrained lower line.
    this.eyes = [];
    this.irisMat = new THREE.MeshBasicMaterial({ map: circleTexture(eyeHex || '#6b4934'), transparent: true });
    for (const side of [-1, 1]) {
      const eye = new THREE.Group(); eye.position.copy(surface(side * 0.245, -0.07, 0.028)); eye.rotation.y = side * 0.25; head.add(eye);
      const eyeShape = new THREE.Shape(); eyeShape.moveTo(-0.165, 0);
      eyeShape.bezierCurveTo(-0.105, 0.105, 0.105, 0.105, 0.165, 0);
      eyeShape.bezierCurveTo(0.105, -0.072, -0.105, -0.072, -0.165, 0);
      const white = new THREE.Mesh(new THREE.ShapeGeometry(eyeShape, 18), new THREE.MeshBasicMaterial({ color: 0xfffbf0, side: THREE.DoubleSide }));
      eye.add(white);
      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.09, 28), this.irisMat); iris.position.z = 0.012; eye.add(iris);
      const upperCurve = new THREE.CubicBezierCurve3(new THREE.Vector3(-0.165, 0, 0), new THREE.Vector3(-0.105, 0.105, 0), new THREE.Vector3(0.105, 0.105, 0), new THREE.Vector3(0.165, 0, 0));
      const upper = new THREE.Mesh(new THREE.TubeGeometry(upperCurve, 24, 0.018, 6, false), ink); upper.position.z = 0.021; eye.add(upper);
      const lowerCurve = new THREE.CubicBezierCurve3(new THREE.Vector3(-0.145, -0.012, 0), new THREE.Vector3(-0.08, -0.065, 0), new THREE.Vector3(0.08, -0.065, 0), new THREE.Vector3(0.145, -0.012, 0));
      const lower = new THREE.Mesh(new THREE.TubeGeometry(lowerCurve, 20, 0.006, 5, false), ink); lower.position.z = 0.02; eye.add(lower);
      // Brow is a broad tapered shape, not a tube.
      const browShape = new THREE.Shape();
      browShape.moveTo(0, 0); browShape.quadraticCurveTo(0.13, 0.09, 0.28, 0.025);
      browShape.quadraticCurveTo(0.14, 0.12, 0, 0.045); browShape.closePath();
      const brow = new THREE.Mesh(new THREE.ShapeGeometry(browShape, 10), ink);
      brow.scale.x = side; brow.position.copy(surface(side * 0.11, 0.105, 0.026)); brow.rotation.y = side * 0.25; head.add(brow);
      this.eyes.push({ group: eye, iris, brow, side, browY: brow.position.y });
    }

    // A restrained button nose with a curved ink hook and two nostrils.
    const nose = outline(new THREE.Mesh(new THREE.SphereGeometry(0.078, 18, 12), skin), 0.01);
    nose.scale.set(0.78, 0.68, 1.4); nose.position.copy(surface(0, -0.31, 0.015)); head.add(nose);
    const noseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.035, 0.06, 0), new THREE.Vector3(0.057, 0.005, 0),
      new THREE.Vector3(0.035, -0.04, 0), new THREE.Vector3(-0.025, -0.04, 0),
    ]);
    const hook = new THREE.Mesh(new THREE.TubeGeometry(noseCurve, 14, 0.008, 5), ink);
    hook.position.copy(surface(0, -0.315, 0.105)); head.add(hook);
    for (const side of [-1, 1]) {
      const nostril = new THREE.Mesh(new THREE.CircleGeometry(0.01, 10), ink);
      nostril.position.copy(surface(side * 0.035, -0.355, 0.09)); head.add(nostril);
    }

    this.mouth = new THREE.Group(); this.mouth.position.copy(surface(0, -0.5, 0.02)); head.add(this.mouth);
    this.ink = ink;
    this.mouthInside = new THREE.MeshBasicMaterial({ color: 0x64222a, side: THREE.DoubleSide });
    this.tongueMaterial = new THREE.MeshBasicMaterial({ color: 0xdf7480, side: THREE.DoubleSide });
    this.lipShade = new THREE.MeshBasicMaterial({ color: 0xc48357, side: THREE.DoubleSide });

    // Outfit: broad orange torso, neck, and two extruded gold wings forming the high V collar.
    const robe = toon('#c6531f'), robeDark = new THREE.MeshBasicMaterial({ color: 0x8f321b });
    const torso = outline(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), robe), 0.025);
    torso.scale.set(1.62, 0.63, 0.5); torso.position.set(0, -0.48, -0.1); this.body.add(torso);
    const neck = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.54, 20), skinShadow), 0.018);
    neck.position.set(0, 0.29, -0.06); this.body.add(neck);
    for (const side of [-1, 1]) {
      const fold = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.012, 5, 22, 0.72), robeDark);
      fold.position.set(side * 0.48, -0.25, 0.43); fold.rotation.z = side > 0 ? 2.25 : 0.18; this.body.add(fold);
      const collarShape = new THREE.Shape();
      collarShape.moveTo(0, -0.18); collarShape.lineTo(side * 0.38, 0.25); collarShape.lineTo(side * 0.46, 0.58);
      collarShape.quadraticCurveTo(side * 0.78, 0.38, side * 1.08, 0.22);
      collarShape.quadraticCurveTo(side * 1.2, 0.03, side * 1.04, -0.1);
      collarShape.quadraticCurveTo(side * 0.55, -0.2, 0, -0.18); collarShape.closePath();
      const cg = new THREE.ExtrudeGeometry(collarShape, { depth: 0.11, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 });
      cg.translate(0, 0, 0.31);
      const collar = outline(new THREE.Mesh(cg, toon(side < 0 ? '#e4b44e' : '#d9a33d')), 0.018); this.body.add(collar);
      const seam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(side * 0.42, 0.47, 0.45), new THREE.Vector3(side * 0.68, 0.12, 0.45), new THREE.Vector3(side * 0.38, -0.1, 0.45)), 18, 0.011, 5), darkGold);
      this.body.add(seam);
    }
    this.setGlow(this.glow);
  }

  resize(W, H) {
    if (this.canvas.width === W && this.canvas.height === H) return;
    this.renderer.setSize(W, H, false);
    this.camera.left = 0; this.camera.right = W; this.camera.top = 0; this.camera.bottom = -H; this.camera.updateProjectionMatrix();
  }

  update(lms, blend, W, H, S, skinRgb, eyeHex, mat) {
    this.resize(W, H);
    const skin = '#' + (skinRgb || [232, 176, 126]).map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
    this.build(S, skin, eyeHex || '#6b4934');
    const lm = (i) => new THREE.Vector3(lms[i].x * W, -lms[i].y * H, -lms[i].z * W);
    const left = lm(234), right = lm(454), top = lm(10), chin = lm(152), centerLandmark = lm(168);
    const size = left.distanceTo(right) * (S.animeSize ?? 1);
    const xAxis = right.clone().sub(left).normalize();
    const up = top.clone().sub(chin); const yAxis = up.sub(xAxis.clone().multiplyScalar(up.dot(xAxis))).normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    if (mat?.length === 16) {
      const faceMatrix = new THREE.Matrix4().fromArray(mat);
      rotation.setFromRotationMatrix(new THREE.Matrix4().extractRotation(faceMatrix));
    }
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
    const upward = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);
    const center = centerLandmark.clone().sub(facing.multiplyScalar(size * 0.42)).add(upward.multiplyScalar(size * 0.07));
    this.debug = { yaw: new THREE.Euler().setFromQuaternion(rotation, 'YXZ').y * 180 / Math.PI, triangles: this.renderer.info.render.triangles };
    if (!this.pose) this.pose = { rotation, center, size };
    else { this.pose.rotation.slerp(rotation, 0.52); this.pose.center.lerp(center, 0.5); this.pose.size += (size - this.pose.size) * 0.32; }
    this.applyPose(); this.expressions(blend || {}); this.renderer.render(this.scene, this.camera);
  }

  applyPose() {
    this.root.position.copy(this.pose.center); this.root.quaternion.copy(this.pose.rotation); this.root.scale.setScalar(this.pose.size);
    const yaw = new THREE.Euler().setFromQuaternion(this.pose.rotation, 'YXZ').y;
    this.body.position.set(this.pose.center.x, this.pose.center.y - this.pose.size * 1.02, this.pose.center.z - this.pose.size * 0.12);
    this.body.rotation.set(0, yaw * 0.32, 0); this.body.scale.setScalar(this.pose.size);
  }

  expressions(blend) {
    const b = (name) => blend[name] || 0;
    const gx = (b('eyeLookOutLeft') - b('eyeLookInLeft') + b('eyeLookInRight') - b('eyeLookOutRight')) * 0.5;
    const gy = (b('eyeLookUpLeft') + b('eyeLookUpRight') - b('eyeLookDownLeft') - b('eyeLookDownRight')) * 0.5;
    for (const eye of this.eyes) {
      const blink = eye.side < 0 ? b('eyeBlinkRight') : b('eyeBlinkLeft');
      eye.group.scale.y = clamp(1 - (blink - 0.08) / 0.65, 0.045, 1);
      eye.iris.position.x = clamp(gx, -1, 1) * 0.035; eye.iris.position.y = clamp(gy, -1, 1) * 0.03;
      const up = b('browInnerUp') * 0.55 + (eye.side < 0 ? b('browOuterUpRight') : b('browOuterUpLeft')) * 0.45;
      const down = eye.side < 0 ? b('browDownRight') : b('browDownLeft');
      eye.brow.position.y = eye.browY + up * 0.07 - down * 0.035;
    }
    this.drawMouth(b('jawOpen'), (b('mouthSmileLeft') + b('mouthSmileRight')) * 0.5, b('mouthPucker'), b('mouthFunnel'), b('tongueOut'));
  }

  drawMouth(jaw, smile, pucker, funnel, tongueOut) {
    for (const child of this.mouth.children) child.geometry?.dispose();
    this.mouth.clear();
    const width = clamp(0.21 + smile * 0.055 - pucker * 0.08, 0.08, 0.29);
    const height = clamp(jaw * 0.24 + funnel * 0.07, 0, 0.22);
    const curveMesh = (curve, radius, material = this.ink) => new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radius, 5), material);
    if (height < 0.018) {
      const corners = 0.035 + smile * 0.045;
      this.mouth.add(curveMesh(new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(-width, corners, 0), new THREE.Vector3(0, -0.075, 0.012), new THREE.Vector3(width, corners, 0)), 0.009));
      const lip = new THREE.Mesh(new THREE.CircleGeometry(1, 18), this.lipShade); lip.scale.set(0.06, 0.014, 1); lip.position.set(0, -0.1, 0.005); this.mouth.add(lip);
      return;
    }
    const shape = new THREE.Shape(); shape.moveTo(-width, 0.03); shape.quadraticCurveTo(0, -0.01, width, 0.03);
    shape.quadraticCurveTo(width * 0.88, -height, 0, -height); shape.quadraticCurveTo(-width * 0.88, -height, -width, 0.03); shape.closePath();
    this.mouth.add(new THREE.Mesh(new THREE.ShapeGeometry(shape, 16), this.mouthInside));
    this.mouth.add(curveMesh(new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-width, 0.035, 0.006), new THREE.Vector3(0, -0.01, 0.012), new THREE.Vector3(width, 0.035, 0.006)), 0.009));
    if (tongueOut > 0.04) {
      const length = 0.1 + tongueOut * 0.24;
      const tongueShape = new THREE.Shape(); tongueShape.moveTo(-0.12, -height * 0.65); tongueShape.lineTo(0.12, -height * 0.65);
      tongueShape.bezierCurveTo(0.14, -height * 0.65 - length, -0.14, -height * 0.65 - length, -0.12, -height * 0.65); tongueShape.closePath();
      const tongue = new THREE.Mesh(new THREE.ShapeGeometry(tongueShape, 16), this.tongueMaterial); tongue.position.z = 0.015; this.mouth.add(tongue);
      this.mouth.add(curveMesh(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -height * 0.7, 0.02),
        new THREE.Vector3(0.008, -height * 0.7 - length * 0.35, 0.02), new THREE.Vector3(0, -height * 0.7 - length * 0.58, 0.02)), 0.004, this.ink));
    } else {
      const tongue = new THREE.Mesh(new THREE.CircleGeometry(1, 20), this.tongueMaterial);
      tongue.scale.set(width * 0.62, height * 0.3, 1); tongue.position.set(0, -height * 0.78, 0.008); this.mouth.add(tongue);
    }
  }

  studio(S, skinHex, eyeHex, W, H, yawDeg, pitchDeg, blend = {}) {
    this.resize(W, H); this.build(S, skinHex || '#e8b07e', eyeHex || '#6b4934');
    const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchDeg * Math.PI / 180, yawDeg * Math.PI / 180, 0, 'YXZ'));
    this.pose = { rotation, center: new THREE.Vector3(W * 0.5, -H * 0.4, 0), size: H * 0.36 };
    this.applyPose(); this.expressions(blend); this.renderer.render(this.scene, this.camera);
    this.debug = { triangles: this.renderer.info.render.triangles };
  }

  clear() { this.renderer.clear(); }
}
