const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 420, height: 640 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://127.0.0.1:10877/controller/'); await p.waitForSelector('.scenes');
  const get = async () => (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const before = await get();
  try {
  for (const sc of ['Arrow', 'Bald', '2D face', '3D face']) {
    await p.click(`.scenes button:has-text("${sc}")`); await p.waitForTimeout(300);
    const s = await get(); console.log(sc, '-> arrow', s.arrow, 'bald', s.bald, 'anime', s.anime, 'face3d', s.face3d, 'tab', await p.textContent('nav button.sel'));
  }
  for (const t of ['Position', 'Size', 'Look', 'Bald', 'Face', 'More']) {
    await p.click(`nav button:has-text("${t}")`); await p.waitForTimeout(100);
    const over = await p.evaluate(() => document.documentElement.scrollHeight > innerHeight || [...document.querySelectorAll('main *')].some((e) => e.getBoundingClientRect().bottom > document.querySelector('footer').getBoundingClientRect().top + 1));
    console.log('tab', t, 'overflows:', over);
    await p.screenshot({ path: path.join(__dirname, `ctl6-${t}.png`) });
  }
  await p.click('nav button:has-text("Face")');
  await p.click('.small:has-text("Short")'); await p.click('.swatch >> nth=2'); await p.waitForTimeout(300);
  const s = await get(); console.log('anime hair', s.animeHair, s.hairColor);
  } finally {
  // restore Jeff's scene
  await fetch('http://127.0.0.1:10877/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ face3d: before.face3d, arrow: before.arrow, bald: before.bald, anime: before.anime, animeHair: before.animeHair, hairColor: before.hairColor }) });
  }
  console.log('errors', JSON.stringify(errs)); await b.close();
})();

