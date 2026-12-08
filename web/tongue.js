// Airbender Arrow — tongue detector — v1.0 — 2026-12-07
// The face tracker has no "tongue out" reading, so this looks at the picture: a tongue that is out
// covers the lower lip and the skin just below it with pink. Compares that patch's redness with the
// cheek's. Returns 0..1 (smoothed); 1 = tongue clearly out.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Tongue {
  constructor() { this.v = 0; this.raw = 0; }
  measure(ctx, lms, W, H, blend) {
    const px = (i) => [lms[i].x * W, lms[i].y * H];
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const w = Math.hypot(px(454)[0] - px(234)[0], px(454)[1] - px(234)[1]);
    const r = Math.max(2, Math.round(w * 0.025));
    const avg = ([x, y]) => {
      x = Math.round(x); y = Math.round(y);
      if (x < r || y < r || x > W - r || y > H - r) return null;
      const d = ctx.getImageData(x - r, y - r, 2 * r, 2 * r).data; let R = 0, G = 0, B = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
      return [R / n, G / n, B / n];
    };
    // redness: how far red sits above green, relative to brightness (tongue ~0.45+, skin ~0.2-0.3)
    const red = (c) => (c ? (c[0] - c[1]) / Math.max(30, c[0]) : null);
    const skin = [avg(px(50)), avg(px(280))].map(red).filter((v) => v !== null);
    const below = [avg(lerp(px(17), px(152), 0.35)), avg(lerp(px(17), px(152), 0.55))].map(red).filter((v) => v !== null);
    if (!skin.length || !below.length) return this.v;
    const sk = skin.reduce((a, b) => a + b) / skin.length, bl = Math.max(...below);
    const jaw = blend?.jawOpen ?? 0;
    this.raw = bl - sk;
    const t = clamp((this.raw - 0.1) / 0.12, 0, 1) * clamp((jaw + 0.15) / 0.25, 0, 1);
    this.v += (t - this.v) * 0.5;
    return this.v;
  }
}
