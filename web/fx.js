// Airbender Arrow — anime effects layer — v1.1 — 2026-12-08
// Drawn on its own canvas above every scene (arrow, bald, 2D and 3D face), placed from the face landmarks:
// - glow ("Avatar state"): eyes and arrow light up white-blue, ramping in and out
// - wind: air streams swirling around the head and shoulders, with little curls drifting up
// - blast: open the mouth wide and rings of air burst out of it
// - WAZZZUP!: a 50s-comic speech bubble (white oval, thick black border, funnel tail to the mouth), ~3 s
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeBack = (x) => { const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

export class Fx {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.wzStart = -1e9; this.glow = 0; this.windOn = 0; this.rings = []; this.curls = []; this.lastT = 0; this.blastCool = 0;
  }
  get busy() { return this.glow > 0.01 || this.windOn > 0.01 || this.rings.length > 0 || this.wazzupOn; }
  wazzup(t) { this.wzStart = t; }
  get wazzupOn() { return performance.now() - this.wzStart < 3200; }

  // anchors (optional, from the model): { eyes: [{x, y, r}], arrow: [[x, y], ...] | null, arrowDone: bool } in pixels
  draw(lms, W, H, S, t, blend, anchors) {
    const c = this.c, g = this.g;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    g.clearRect(0, 0, W, H);
    const dt = clamp((t - (this.lastT || t)) / 1000, 0, 0.1); this.lastT = t;
    this.glow += ((S.fxGlow ? 1 : 0) - this.glow) * clamp(dt * 4, 0, 1);
    this.windOn += ((S.fxWind ? 1 : 0) - this.windOn) * clamp(dt * 2, 0, 1);
    if (!lms) { this.rings = []; return; }
    const P = (i) => [lms[i].x * W, lms[i].y * H];
    const L = P(234), R = P(454), mid = P(168), top = P(10), chin = P(152);
    const w = Math.hypot(R[0] - L[0], R[1] - L[1]);
    let ux = top[0] - chin[0], uy = top[1] - chin[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul; // head "up"
    const rx = -uy, ry = ux; // head "right" (picture)
    const at = (a, b) => [mid[0] + rx * a * w + ux * b * w, mid[1] + ry * a * w + uy * b * w];
    const head = at(0, 0.35);

    if (this.windOn > 0.01) this.wind(g, head, w, t, dt, this.windOn);
    if (S.fxBlast) this.blast(g, P, w, blend, dt);
    else this.rings = [];
    if (this.glow > 0.01) this.avatar(g, P, at, w, t, S, this.glow, anchors);
    if (t - this.wzStart < 3200) this.bubble(g, anchors?.mouth || [(P(13)[0] + P(14)[0]) / 2, (P(13)[1] + P(14)[1]) / 2], w, W, H, (t - this.wzStart) / 1000, !!S.mirror);
  }

  avatar(g, P, at, w, t, S, k, an) {
    const pulse = 0.85 + 0.15 * Math.sin(t / 140);
    g.save();
    g.globalCompositeOperation = 'lighter';
    // arrow: shaft from the crown, big head pointing to between the brows
    const hh = 0.36 * (S.head || 1), hw = Math.min(0.13 * (S.width || 1.3), 0.8 * hh), tip = 0.3 + 0.1 * (S.lift || 0.5), base = tip + 0.22 * (S.headLength || 1.8);
    const pts = an?.arrow || [[-hw, 1.45], [-hw, base], [-hh, base], [0, tip], [hh, base], [hw, base], [hw, 1.45]].map(([a, b]) => at(a, b));
    const shape = () => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); };
    g.shadowColor = `rgba(120, 220, 255, ${0.9 * k})`;
    if (!an?.arrowDone) for (const [blur, a] of [[w * 0.35, 0.25], [w * 0.15, 0.35], [w * 0.04, 0.55]]) {
      g.shadowBlur = blur * pulse; shape(); g.fillStyle = `rgba(190, 240, 255, ${a * k})`; g.fill();
    }
    // eyes: white-hot, with a soft blue halo
    const eyes = an?.eyes || [[468, 33, 133], [473, 263, 362]].map(([iris, a, b]) => ({ x: P(iris)[0], y: P(iris)[1], r: Math.hypot(P(a)[0] - P(b)[0], P(a)[1] - P(b)[1]) }));
    for (const e of eyes) {
      const c = [e.x, e.y], ew = e.r;
      const r = ew * 1.4 * pulse;
      const rg = g.createRadialGradient(c[0], c[1], 0, c[0], c[1], r);
      rg.addColorStop(0, `rgba(255,255,255,${k})`); rg.addColorStop(0.3, `rgba(200,245,255,${0.85 * k})`); rg.addColorStop(1, 'rgba(80,180,255,0)');
      g.shadowBlur = 0; g.fillStyle = rg; g.beginPath(); g.arc(c[0], c[1], r, 0, Math.PI * 2); g.fill();
      g.fillStyle = `rgba(255,255,255,${0.9 * k})`; g.beginPath(); g.ellipse(c[0], c[1], ew * 0.55, ew * 0.28, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  wind(g, head, w, t, dt, k) {
    g.save();
    g.lineCap = 'round';
    // streams: arcs of tilted ellipses around the head and shoulders, each a tapered streak
    const N = 7;
    for (let i = 0; i < N; i++) {
      const tilt = -0.35 + (i / N) * 0.7, cy = head[1] + w * (-0.6 + i * 0.35);
      const rx = w * (1.25 + 0.18 * Math.sin(i * 2.1)), ry = w * (0.28 + 0.05 * i);
      const phase = t / (650 + i * 60) + i * 1.7;
      const len = 1.4 + 0.3 * Math.sin(i);
      const segs = 18;
      for (let s = 0; s < segs; s++) {
        const a0 = phase + (s / segs) * len, a1 = phase + ((s + 1) / segs) * len;
        const p = (a) => { const x = Math.cos(a) * rx, y = Math.sin(a) * ry; return [head[0] + x * Math.cos(tilt) - y * Math.sin(tilt), cy + x * Math.sin(tilt) + y * Math.cos(tilt)]; };
        const [x0, y0] = p(a0), [x1, y1] = p(a1);
        const front = Math.sin(a0) > 0; // lower half of the ellipse passes in front of the face
        const f = s / segs;
        g.strokeStyle = `rgba(235, 248, 255, ${(front ? 0.55 : 0.22) * f * k})`;
        g.lineWidth = w * (0.006 + 0.028 * f);
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
    }
    // curls: little spirals that drift up and fade
    if (Math.random() < dt * 5 * k) this.curls.push({ x: head[0] + (Math.random() - 0.5) * w * 2.6, y: head[1] + w * (0.4 + Math.random() * 1.2), age: 0, s: w * (0.12 + Math.random() * 0.12), dir: Math.random() < 0.5 ? -1 : 1 });
    this.curls = this.curls.filter((c) => (c.age += dt) < 1.6);
    for (const c of this.curls) {
      const a = Math.sin((c.age / 1.6) * Math.PI) * 0.7 * k, y = c.y - c.age * w * 0.6;
      g.strokeStyle = `rgba(240, 250, 255, ${a})`; g.lineWidth = w * 0.012;
      g.beginPath();
      for (let j = 0; j <= 30; j++) {
        const th = j / 30 * Math.PI * 3.2 * c.dir + c.age * 3, r = c.s * (1 - j / 34);
        const x = c.x + Math.cos(th) * r, yy = y + Math.sin(th) * r * 0.8;
        j ? g.lineTo(x, yy) : g.moveTo(x, yy);
      }
      g.stroke();
    }
    g.restore();
  }

  // comic speech bubble beside the head, its funnel tail pointing at the mouth
  bubble(g, mouth, w, W, H, age, mirror) {
    const pop = age < 0.25 ? easeBack(age / 0.25) : age > 2.9 ? Math.max(0, 1 - (age - 2.9) / 0.3) : 1;
    if (pop <= 0) return;
    const rx = w * 1.2, ry = w * 0.56;
    // to the side with more room (in the picture as it is shown), above the mouth
    const shownX = mirror ? W - mouth[0] : mouth[0];
    const side = shownX < W / 2 ? 1 : -1, dir = mirror ? -side : side;
    let cx = mouth[0] + dir * w * 1.75, cy = mouth[1] - w * 1.2;
    cx = clamp(cx, rx + 8, W - rx - 8); cy = clamp(cy, ry + 8, H - ry - 8);
    const wob = Math.sin(age * 9) * 0.02;
    g.save();
    g.translate(cx, cy); g.scale(pop * (1 + wob), pop * (1 - wob)); g.translate(-cx, -cy);
    // tail: a curved funnel from the oval's lower edge to just short of the mouth
    const dl = Math.hypot(cx - mouth[0], cy - mouth[1]) || 1, gap = w * 0.05; // tip stops at the lips
    const mx = mouth[0] + (cx - mouth[0]) / dl * gap, my = mouth[1] + (cy - mouth[1]) / dl * gap;
    const bx = cx - dir * rx * 0.35, by = cy + ry * 0.55, half = w * 0.16;
    const tail = () => {
      g.beginPath();
      g.moveTo(bx - half, by);
      g.quadraticCurveTo((bx + mx) / 2 - dir * w * 0.12, (by + my) / 2 - w * 0.05, mx, my);
      g.quadraticCurveTo((bx + mx) / 2 + dir * w * 0.05, (by + my) / 2 - w * 0.12, bx + half, by - half * 0.4);
      g.closePath();
    };
    const oval = () => { g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); };
    const L = Math.max(4, w * 0.055);
    g.lineJoin = 'round'; g.strokeStyle = '#000'; g.lineWidth = L * 2;
    tail(); g.stroke(); oval(); g.stroke();
    g.fillStyle = '#fff'; tail(); g.fill(); oval(); g.fill();
    // lettering: heavy, slightly tilted, readable even when the picture is mirrored
    g.translate(cx, cy); if (mirror) g.scale(-1, 1); g.rotate(-0.06);
    const size = rx * 0.34;
    const font = (z) => `900 ${z}px Impact, "Arial Black", "Segoe UI Black", sans-serif`;
    g.font = font(size);
    const fit = Math.min(1, (rx * 1.6) / g.measureText('WAZZZUP!').width); // stay inside the oval
    g.font = font(size * fit);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // high contrast after video compression: solid black letters on the white bubble, and a red
    // comic drop shadow kept apart from the black by a white gap (red touching black smears)
    const z = size * fit, y0 = z * 0.04, off = z * 0.07;
    g.lineWidth = z * 0.12; g.strokeStyle = '#fff';
    g.strokeText('WAZZZUP!', off, y0 + off); g.fillStyle = '#ff1f1f'; g.fillText('WAZZZUP!', off, y0 + off);
    g.lineWidth = z * 0.1; g.strokeStyle = '#fff'; g.strokeText('WAZZZUP!', 0, y0);
    g.fillStyle = '#000'; g.fillText('WAZZZUP!', 0, y0);
    g.restore();
  }

  blast(g, P, w, blend, dt) {
    const jaw = blend?.jawOpen || 0;
    this.blastCool -= dt;
    const m = [(P(13)[0] + P(14)[0]) / 2, (P(13)[1] + P(14)[1]) / 2];
    if (jaw > 0.55 && this.blastCool <= 0) { this.rings.push({ x: m[0], y: m[1], age: 0 }); this.blastCool = 0.18; }
    this.rings = this.rings.filter((r) => (r.age += dt) < 0.9);
    g.save();
    for (const r of this.rings) {
      const f = r.age / 0.9, rad = w * (0.15 + f * 1.6);
      g.strokeStyle = `rgba(230, 248, 255, ${0.75 * (1 - f)})`; g.lineWidth = w * 0.04 * (1 - f) + 1;
      g.beginPath(); g.ellipse(r.x, r.y + f * w * 0.1, rad, rad * 0.55, 0, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }
}
