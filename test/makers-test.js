// Controller: scene "2D face" shows the Made-by row; effect buttons toggle settings. node makers-test.js
const { chromium } = require('playwright');
(async () => {
  const before = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 460, height: 820 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:10877/controller/'); await p.waitForSelector('.scenes button');
  await p.click('.scenes button:has-text("2D face")'); await p.waitForTimeout(600);
  const row2 = await p.$$eval('.makers button', (bs) => bs.map((x) => x.textContent.trim() + (x.disabled ? '(off)' : '')));
  await p.click('.effects button:has-text("Avatar glow")'); await p.waitForTimeout(800);
  const s1 = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  await p.screenshot({ path: 'render/controller-makers.png' });
  await p.click('.scenes button:has-text("3D face")'); await p.waitForTimeout(600);
  const row3 = await p.$$eval('.makers button', (bs) => bs.map((x) => x.textContent.trim() + (x.disabled ? '(off)' : '')));
  console.log(JSON.stringify({ row2, row3, glowOn: s1.fxGlow, anime: s1.anime, errs }));
  await b.close();
  await fetch('http://127.0.0.1:10877/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fxGlow: false, anime: before.anime, face3d: before.face3d, bald: before.bald }) });
})();
