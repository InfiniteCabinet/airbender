// Screenshot the 2D face studio sheet. node studio2d-shot.js <out.png> [model: ours|fable|codex|grok] [settings-json]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
  p.on('pageerror', (e) => console.log('pageerror:', e.message));
  p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
  await p.goto('http://127.0.0.1:10877/studio2d.html?model=' + (process.argv[3] || 'ours') + '&s=' + encodeURIComponent(process.argv[4] || '{}'));
  await p.waitForFunction(() => window.__studioDone, null, { timeout: 60000 });
  await p.locator('#sheet').screenshot({ path: process.argv[2] || 'studio2d.png' });
  await b.close();
})();
