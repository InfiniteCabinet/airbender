// Loads the page in Chromium with a fake webcam (face.y4m) and saves screenshots.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const y4m = path.join(__dirname, process.env.Y4M||'face.y4m');
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => console.log('console:', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto('http://127.0.0.1:10877/?w=1920&h=1080' + (process.argv[2] || ''));
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(i === 0 ? 6000 : 2500);
    const s = await page.evaluate(() => ({ ...window.__arrow, lastOutline: undefined, skin: window.__arrow.skin?.now, sc: undefined, skinCheck: undefined, dbg: window.__arrow.dbg, status: document.getElementById('status').textContent }));
    console.log(`shot ${i}:`, JSON.stringify(s));
    await page.screenshot({ path: path.join(__dirname, `shot-${i}.png`) });
  }
  await browser.close();
})();




