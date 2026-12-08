const { chromium } = require('playwright');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:38879');
  const page = b.contexts()[0].pages()[0];
  const r = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return { outline: window.__arrow.lastOutline?.length, sample: window.__arrow.lastOutline?.slice(0, 3), canvases: [...document.querySelectorAll('canvas')].map((x) => [x.id, x.width, x.height, x.style.display]) };
  });
  console.log(JSON.stringify(r));
  await page.screenshot({ path: process.argv[2] });
  process.exit(0);
})();
