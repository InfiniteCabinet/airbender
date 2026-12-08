const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 420, height: 640 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:10877/controller/'); await p.waitForSelector('nav');
  await p.click('nav button:has-text("More")'); await p.click('.small:has-text("Start")');
  await p.waitForSelector('.posebox', { timeout: 5000 });
  await p.waitForTimeout(1500); await p.screenshot({ path: path.join(__dirname, 'pose-ui.png') });
  console.log('overlay:', (await p.textContent('.posebox .step')).trim(), '|', (await p.textContent('.posebox .say')).trim().slice(0, 40));
  await p.waitForTimeout(6000);
  console.log('after first shot:', (await p.textContent('.posebox .step')).trim());
  await p.click('.posebox button'); await p.waitForTimeout(500);
  console.log('stopped, overlay gone:', !(await p.$('.posebox')), 'msg:', await p.textContent('.posemsg'), 'errors', JSON.stringify(errs));
  await b.close();
})();
