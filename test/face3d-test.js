// 3D face test: own page, settings passed in by forcing them on the page (does not touch Jeff's live settings)
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const y4m = path.join(__dirname, process.env.Y4M || 'face.y4m');
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('pageerror:', e.message));
  p.on('console', (m) => /error|3D/i.test(m.text()) && !/XNNPACK/.test(m.text()) && console.log('console:', m.text()));
  // block live settings: serve test settings instead
  const live = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const test = { ...live, face3d: true, anime: false, bald: false, animeHair: 'spiky', skinPick: false, ...JSON.parse(process.env.OVERRIDE || '{}') };
  await p.route('**/api/settings', (r) => r.fulfill({ json: { settings: test } }));
  await p.route('**/api/events**', (r) => r.abort());
  await p.goto('http://127.0.0.1:10877/?w=1280&h=720');
  await p.waitForTimeout(9000);
  const s = await p.evaluate(() => ({ faces: window.__arrow.faces, frames: window.__arrow.frames }));
  console.log(JSON.stringify(s));
  await p.screenshot({ path: path.join(__dirname, process.env.OUT || 'face3d.png') });
  await b.close();
})();

