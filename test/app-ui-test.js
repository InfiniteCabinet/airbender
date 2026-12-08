// Airbender app UI test - v1.0.0 - 2026-12-08
// Needs the app running on 38877 (source or installed). Screenshots the controller (app bar),
// the Troubleshoot panel and the Preview window, and checks the preview stream delivers frames.
// Usage: node app-ui-test.js [outdir]
const { chromium } = require('playwright');
const path = require('path');
const out = process.argv[2] || __dirname;
(async () => {
  const browser = await chromium.launch({ channel: 'msedge' });
  const ctl = await browser.newPage({ viewport: { width: 440, height: 900 } });
  const errors = [];
  ctl.on('pageerror', (e) => errors.push(e.message));
  await ctl.goto('http://127.0.0.1:38877/controller/');
  await ctl.waitForSelector('.appbar', { timeout: 15000 });
  await ctl.waitForTimeout(1500);
  const bar = await ctl.$eval('.appbar', (e) => e.innerText);
  console.log('appbar:', JSON.stringify(bar));
  await ctl.screenshot({ path: path.join(out, 'app-controller.png') });
  for (const label of ['Preview', 'Pause', 'Restart', 'Troubleshoot', 'Quit']) {
    const n = await ctl.locator('.appbtns button', { hasText: label }).count();
    if (!n) throw new Error('missing button ' + label);
  }
  await ctl.locator('.appbtns button', { hasText: 'Troubleshoot' }).click();
  await ctl.waitForSelector('.doctor h3', { timeout: 10000 });
  console.log('doctor:', JSON.stringify(await ctl.$eval('.doctor', (e) => e.innerText.slice(0, 400))));
  await ctl.screenshot({ path: path.join(out, 'app-troubleshoot.png') });
  await ctl.locator('.doctor > button', { hasText: 'Close' }).click();

  // pause -> card; resume
  await ctl.locator('.appbtns button', { hasText: 'Pause' }).click();
  await ctl.waitForSelector('.appbtns button:has-text("Resume")', { timeout: 5000 });
  const prev = await browser.newPage({ viewport: { width: 960, height: 600 } });
  await prev.goto('http://127.0.0.1:38877/preview');
  await prev.waitForTimeout(2500);
  await prev.screenshot({ path: path.join(out, 'app-preview-paused.png') });
  await ctl.locator('.appbtns button', { hasText: 'Resume' }).click();
  await prev.waitForTimeout(20000); // page restarts, model loads
  await prev.screenshot({ path: path.join(out, 'app-preview.png') });
  const size = await prev.$eval('img', (i) => [i.naturalWidth, i.naturalHeight]);
  console.log('preview image', size);
  console.log('page errors:', errors.length ? errors : 'none');
  await browser.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
