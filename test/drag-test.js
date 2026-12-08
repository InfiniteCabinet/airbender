const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 420, height: 640 } });
  await p.goto('http://127.0.0.1:10877/controller/'); await p.waitForSelector('input[type=range]');
  const r = (await p.$$('input[type=range]'))[0]; const bb = await r.boundingBox();
  const before = await r.evaluate((e) => e.value);
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down();
  const seen = [];
  for (let i = 1; i <= 10; i++) { await p.mouse.move(bb.x + bb.width / 2 + i * 12, bb.y + bb.height / 2); await p.waitForTimeout(60); seen.push(await r.evaluate((e) => e.value)); }
  await p.mouse.up(); await p.waitForTimeout(400);
  console.log('before', before, 'during', seen.join(','), 'after', await r.evaluate((e) => e.value));
  await b.close();
})();
