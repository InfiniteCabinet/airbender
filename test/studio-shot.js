// Screenshot the model studio sheet. node studio-shot.js <out.png> [settings-json] [model: ours|fable|codex|grok]
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1080, height: 1080 } });
  p.on('pageerror', (e) => console.log('pageerror:', e.message));
  await p.goto('http://127.0.0.1:10877/studio.html?ref=/_test/ref.png&s=' + encodeURIComponent(process.argv[3] || '{}') + '&model=' + (process.argv[4] || 'ours'));
  await p.waitForFunction(() => window.__studioDone, null, { timeout: 30000 });
  await p.locator('#sheet').screenshot({ path: process.argv[2] || 'studio.png' });
  await b.close();
})();
