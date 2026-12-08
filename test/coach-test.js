// Pose coach test: own page (live settings copied, events blocked), drives the coach through poses and screenshots each.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
(async () => {
  const y4m = path.join(__dirname, process.env.Y4M || 'jeff720.y4m');
  const out = path.join(__dirname, 'coach'); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const live = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const test = { ...live, ...JSON.parse(process.env.OVERRIDE || '{}') };
  await p.route('**/api/settings', (r) => r.fulfill({ json: { settings: test } }));
  await p.route('**/api/events**', (r) => r.abort());
  await p.goto('http://127.0.0.1:10877/?w=1280&h=720');
  await p.waitForFunction(() => window.__arrow?.frames > 5, null, { timeout: 30000 });
  const ids = (process.env.IDS || 'straight,turn-left,look-up,tilt-right,wink,mouth-open,lean-in,step-away').split(',');
  await p.evaluate(() => window.__coach.onEvent({ starting: true, total: 20 }));
  await p.waitForTimeout(800);
  await p.screenshot({ path: path.join(out, '00-starting.png') });
  let i = 0;
  for (const id of ids) {
    i++;
    await p.evaluate(([id, i]) => window.__coach.onEvent({ step: i, total: 20, id, text: `Test text for ${id}, a longer sentence so wrapping is checked on the panel.`, left: 3 }), [id, i]);
    await p.waitForTimeout(id === 'straight' ? 2500 : 1200);
    const s = await p.evaluate(() => ({ score: +window.__coach.score.toFixed(2), base: window.__coach.base, faces: window.__arrow.faces }));
    console.log(id, JSON.stringify(s));
    await p.screenshot({ path: path.join(out, `${String(i).padStart(2, '0')}-${id}.png`) });
  }
  await p.evaluate(() => window.__coach.onEvent({ done: true, n: 40 }));
  await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(out, '99-done.png') });
  console.log('page errors:', errs.length ? errs : 'none');
  await b.close();
})();
