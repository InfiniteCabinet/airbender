// Arrow holes test - v1.0.0 - 2026-12-07
// The arrow is one filled polygon. If its outline crosses itself, the crossing fills as a hole
// (Jeff: "weird holes where the tip meets the line"). This drives the real page with a fake webcam
// through extreme setting combinations and fails if any outline self-intersects.
// Saves and restores settings.json, so Jeff's look is untouched.
// Usage: node arrow-holes-test.js   (server on 127.0.0.1:10877)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const API = 'http://127.0.0.1:10877/api/settings';
const SETTINGS = path.join(__dirname, '..', 'settings.json');

function segX(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
function crossings(pts) {
  const n = pts.length; let k = 0;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segX(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) k++;
  }
  return k;
}

(async () => {
  const saved = fs.readFileSync(SETTINGS, 'utf8');
  const post = (b) => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const y4m = path.join(__dirname, 'jeff720.y4m');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader'] });
  let bad = 0, runs = 0;
  try {
    await post({ arrow: true, bald: false, anime: false, face3d: false, mirror: false, shift: 0 });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto('http://127.0.0.1:10877/?w=1280&h=720');
    await page.waitForFunction(() => window.__arrow?.lastOutline, null, { timeout: 30000 });
    const combos = [];
    for (const headLength of [0.2, 1.81, 3]) for (const lift of [-1, 0.5, 1]) for (const tail of [0, 0.76, 1.5])
      for (const [width, head] of [[1.3, 1], [3, 0.2], [0.2, 3], [3, 3]]) for (const tilt of [-30, 0, 30])
        combos.push({ headLength, lift, tail, width, head, tilt });
    for (const c of combos) {
      await post(c);
      await page.waitForTimeout(350);
      let worst = 0;
      for (let k = 0; k < 3; k++) {
        const o = await page.evaluate(() => window.__arrow?.lastOutline).catch(() => null); // a hot reload can land mid-call
        if (o) worst = Math.max(worst, crossings(o));
        await page.waitForTimeout(120);
      }
      runs++;
      if (worst) { bad++; console.log('CROSSES', worst, JSON.stringify(c)); if (bad === 1) await page.screenshot({ path: path.join(__dirname, 'arrow-holes-fail.png') }); }
    }
    await post({ headLength: 3, lift: 1, tail: 1.5, width: 3, head: 1, tilt: 0 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(__dirname, 'arrow-holes-extreme.png') });
  } finally {
    await browser.close();
    fs.writeFileSync(SETTINGS, saved);
    await post(JSON.parse(saved));
  }
  console.log(`${runs} combos, ${bad} with a self-crossing outline`);
  process.exit(bad ? 1 : 0);
})();
