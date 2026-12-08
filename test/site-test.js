// Airbender site test - v1.0.0 - 2026-12-08
// Full-page screenshots of the live site at phone and desktop sizes; checks the badge iframe is absent,
// the download link points at the installer, every <details> opens, and nothing scrolls sideways.
// Usage: node site-test.js [outdir] [url]
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || __dirname;
const url = process.argv[3] || 'https://airbender-camera.netlify.app/';
(async () => {
  const browser = await chromium.launch();
  for (const [name, w, h] of [['phone', 390, 844], ['phone-se', 375, 667], ['desktop', 1920, 1080]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    for (const d of await page.$$('details')) await d.evaluate((e) => (e.open = true));
    const r = await page.evaluate(() => ({
      badge: !!document.querySelector('#nl-badge-frame, iframe[src*="netlify"]'),
      href: document.querySelector('a.download')?.getAttribute('href'),
      sideScroll: document.documentElement.scrollWidth > innerWidth,
      images: [...document.images].map((i) => [i.getAttribute('src'), i.naturalWidth > 0]),
    }));
    console.log(name, JSON.stringify(r));
    await page.screenshot({ path: path.join(out, `site-${name}.png`), fullPage: true });
    await page.close();
  }
  await browser.close();
})();
