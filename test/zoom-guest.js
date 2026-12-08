// Test helper: a second Zoom participant. Joins the Zoom test meeting from a Chromium whose webcam
// is a video file (fake device), writes the meeting link to zoom-meeting.txt, stays in for N minutes.
// usage: node zoom-guest.js [minutes] [video.y4m]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const mins = Number(process.argv[2] || 20);
const y4m = path.resolve(process.argv[3] || path.join(__dirname, 'jeff720.y4m'));
const out = (n) => path.join(__dirname, '..', 'standalone', '_test', 'window', n);
(async () => {
  const browser = await chromium.launch({ headless: false, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--window-size=1300,850'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, permissions: ['camera', 'microphone'] });
  const page = await ctx.newPage();
  await page.goto('https://zoom.us/test');
  await page.getByRole('button', { name: 'Join', exact: true }).first().click();
  await page.waitForURL(/\/j\/\d+/, { timeout: 30000, waitUntil: 'commit' });
  fs.writeFileSync(out('zoom-meeting.txt'), page.url().replace(/#.*$/, ''));
  console.log('meeting link saved');
  await page.waitForTimeout(2000);
  await page.getByText('Join from browser').click();
  await page.waitForTimeout(8000);
  await page.screenshot({ path: out('guest-1.png') });
  // name box + join button of the web client preview
  const frame = page.frames().find((f) => f.url().includes('/wc/')) || page;
  const name = frame.locator('input#input-for-name, input[placeholder*="ame"]').first();
  if (await name.count()) { await name.fill('Test Guest'); }
  await page.waitForTimeout(1000);
  const join = frame.getByRole('button', { name: /^Join$/ }).first();
  if (await join.count()) { await join.click(); }
  await page.waitForTimeout(12000);
  await page.screenshot({ path: out('guest-2.png') });
  console.log('in meeting (see guest-2.png); staying', mins, 'min');
  const end = Date.now() + mins * 60000;
  let i = 3;
  while (Date.now() < end) {
    await page.waitForTimeout(60000);
    await page.screenshot({ path: out('guest-latest.png') }).catch(() => {});
    i++;
  }
  await browser.close();
})().catch((e) => { console.log('error:', e.message); process.exit(1); });
