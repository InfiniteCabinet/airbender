// App page debug - v1.0.0 - 2026-12-08
// Opens the installed app's effect page (port 38877) in Edge with the REAL webcam and prints the
// page status, console and any errors. Usage: node app-page-debug.js [extra-query]
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-fake-ui-for-media-stream'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => console.log('console:', m.type(), m.text()));
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto('http://127.0.0.1:38877/?w=1280&h=720' + (process.argv[2] || ''));
  for (let i = 0; i < 4; i++) {
    await page.waitForTimeout(4000);
    const s = await page.evaluate(() => ({ status: document.getElementById('status')?.textContent, frames: window.__arrow?.frames, faces: window.__arrow?.faces, error: window.__arrow?.error,
      cams: null }));
    console.log(JSON.stringify(s));
  }
  console.log(JSON.stringify(await page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d) => d.label))));
  await page.screenshot({ path: __dirname + '/app-page-debug.png' });
  await browser.close();
})();
