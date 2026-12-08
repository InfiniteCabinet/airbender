// Opens an arrow window (fake webcam) and the controller; clicks every tab and control,
// checks the server and the arrow window pick up each change, and saves screenshots.
const { chromium } = require('playwright');
const path = require('path');
const shot = (n) => path.join(__dirname, `ctl-${n}.png`);
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${path.join(__dirname, 'face.y4m')}`] });
  const viewer = await b.newPage({ viewport: { width: 960, height: 540 } });
  await viewer.goto('http://127.0.0.1:10877/?w=960&h=540');
  const ctl = await b.newPage({ viewport: { width: 420, height: 640 } });
  const errors = [];
  ctl.on('pageerror', (e) => errors.push(e.message));
  ctl.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await ctl.goto('http://127.0.0.1:10877/controller/');
  await ctl.waitForSelector('nav');
  await viewer.waitForTimeout(5000);
  await viewer.screenshot({ path: shot('viewer-before') });
  const get = async () => (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const log = [];
  log.push('live badge: ' + (await ctl.textContent('.live')).trim());
  for (const tab of ['Position', 'Size', 'Look', 'Bald', 'Tracking']) {
    await ctl.click(`nav button:has-text("${tab}")`);
    await ctl.screenshot({ path: shot(tab) });
    const ranges = await ctl.$$('input[type=range]');
    for (const r of ranges) { // drag each slider to 75%
      const bb = await r.boundingBox();
      await ctl.mouse.click(bb.x + bb.width * 0.75, bb.y + bb.height / 2);
    }
    const plus = await ctl.$$('button.nudge[aria-label=more]');
    for (const p of plus) await p.click();
    const minus = await ctl.$$('button.nudge[aria-label=less]');
    for (const m of minus) await m.click();
    if (tab === 'Look') { await ctl.click('.swatch[title="Teal"]'); await ctl.click('.toggle input'); }
    if (tab === 'Bald') { await ctl.click('.toggle input'); await ctl.waitForTimeout(200); log.push('bald toggled to ' + (await get()).bald); await ctl.click('.toggle input'); }
    if (tab === 'Tracking') { await ctl.click('.toggle input'); await ctl.click('.toggle input'); }
    await ctl.waitForTimeout(300);
    log.push(`${tab}: ` + JSON.stringify(await get()));
  }
  // overflow check: the panel must fit without scrolling
  log.push('scrolls: ' + (await ctl.evaluate(() => document.documentElement.scrollHeight > innerHeight)));
  await viewer.waitForTimeout(1500);
  await viewer.screenshot({ path: shot('viewer-after') });
  await ctl.click('footer button:has-text("Reset all")');
  await ctl.waitForTimeout(300);
  log.push('after reset: ' + JSON.stringify(await get()));
  log.push('errors: ' + JSON.stringify(errors));
  console.log(log.join('\n'));
  await b.close();
})();

