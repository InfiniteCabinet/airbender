const { chromium } = require('playwright');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:38879');
  const page = b.contexts()[0].pages()[0];
  page.on('console', (m) => console.log('console:', m.type(), m.text().slice(0, 200)));
  for (let i = 0; i < 3; i++) {
    console.log(JSON.stringify(await page.evaluate(async () => ({ url: location.href, status: document.getElementById('status')?.textContent, a: { frames: window.__arrow?.frames, faces: window.__arrow?.faces, error: window.__arrow?.error },
      cams: (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d) => d.label) }))));
    await page.waitForTimeout(3000);
  }
  process.exit(0);
})();
