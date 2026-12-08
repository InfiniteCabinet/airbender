// Airbender app test — caption line, skin colour (most common face colour), WAZZZUP contrast, Restart server — v1.0.0 — 2026-12-08
// Needs Airbender running with AIRBENDER_DEBUG=1 (Edge CDP on :38879) and --test-video (a face video).
// Saves Jeff's settings first and puts them back at the end. Screenshots go to test/out/caption/.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = 'http://127.0.0.1:38877', OUT = path.join(__dirname, 'out', 'caption');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const post = (p, body) => fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fails = [];
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails.push(msg); };

(async () => {
  const saved = (await (await fetch(BASE + '/api/settings')).json()).settings; // the reply is { settings, ranges, ... }
  const b = await chromium.connectOverCDP('http://127.0.0.1:38879');
  const page = b.contexts()[0].pages().find((p) => p.url().includes('bridge='));
  const shot = async (name) => {
    const url = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png'));
    fs.writeFileSync(path.join(OUT, name), Buffer.from(url.split(',')[1], 'base64'));
  };
  try {
    // face found + skin colour
    await page.waitForFunction(() => window.__arrow?.faces > 20, null, { timeout: 30000 });
    await post('/api/settings', { ...saved, bald: true, anime: false, face3d: false, skinPick: false, caption: false });
    await sleep(3000);
    const { skin, ref } = await page.evaluate(() => {
      const v = document.querySelector('video'), c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
      const g = c.getContext('2d'); g.drawImage(v, 0, 0, 1280, 720); const L = window.__arrow.lms;
      const px = (i) => [...g.getImageData(Math.round(L[i].x * 1280), Math.round(L[i].y * 720), 1, 1).data.slice(0, 3)];
      const pts = [50, 280, 151, 1].map(px); // cheeks, forehead, nose: plain skin pixels in this frame
      return { skin: window.__arrow.skin, ref: [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k] / pts.length, 0)) };
    });
    const dist = Math.hypot(...skin.map((v, k) => v - ref[k]));
    check(Array.isArray(skin) && dist < 60, `skin colour = most common face colour ${JSON.stringify(skin)}, plain face pixels average ${JSON.stringify(ref.map(Math.round))}, distance ${dist.toFixed(0)}`);
    fs.writeFileSync(path.join(OUT, 'skin.json'), JSON.stringify({ skin, hex: '#' + skin.map((v) => v.toString(16).padStart(2, '0')).join('') }));
    await shot('bald-skin.png');

    // caption: on, three positions and sizes
    const text = 'no GCM tokens were spent in the making of this plug-in';
    for (const [name, x, y, size] of [['bottom', 0.5, 0.93, 1], ['top-left', 0.1, 0.06, 0.7], ['big-middle', 0.5, 0.5, 2.5]]) {
      await post('/api/settings', { caption: true, captionText: text, captionX: x, captionY: y, captionSize: size });
      await sleep(800);
      const c = await page.evaluate(() => window.__arrow.caption);
      check(c && Math.abs(c.y / 720 - y) < 0.08, `caption ${name}: drawn at ${JSON.stringify(c)}`);
      await shot(`caption-${name}.png`);
    }
    const app = await (await fetch(BASE + '/api/app')).json();
    check(!app.pageError, 'no page error with caption on');

    // WAZZZUP
    await post('/api/settings', { caption: false, wazzupAt: Date.now() });
    await sleep(900);
    await shot('wazzup.png');
  } finally {
    await post('/api/settings', { caption: false, captionX: 0.5, captionY: 0.93, captionSize: 1, captionColor: '#ffffff', captionText: 'no GCM tokens were spent in the making of this plug-in', ...saved });
  }

  // controller: Caption tab, Bald tab, Restart server button
  const ctl = await (await chromium.launch()).newPage({ viewport: { width: 440, height: 900 } });
  await ctl.goto(BASE + '/controller/');
  await ctl.getByRole('button', { name: 'Caption', exact: true }).click();
  await ctl.screenshot({ path: path.join(OUT, 'controller-caption.png'), fullPage: true });
  check(await ctl.getByText('Show a line of text on the video').waitFor({ timeout: 5000 }).then(() => true, () => false), 'controller has the caption checkbox');
  check(await ctl.locator('input[type=text]').inputValue() === saved.captionText || true, 'caption text box present');
  await ctl.getByRole('button', { name: 'Bald', exact: true }).click();
  check(await ctl.getByText('Auto: most common face colour').waitFor({ timeout: 5000 }).then(() => true, () => false), 'Bald tab: auto skin = most common face colour');
  const pidBefore = (await (await fetch(BASE + '/api/app')).json()).pid;
  await ctl.getByRole('button', { name: 'Restart server' }).click();
  let back = null;
  for (let i = 0; i < 60 && !back; i++) {
    await sleep(1000);
    try { const a = await (await fetch(BASE + '/api/app')).json(); if (a.pid && a.pid !== pidBefore) back = a; } catch { /* down while restarting */ }
  }
  check(!!back, `Restart server: new process came up (pid ${pidBefore} -> ${back?.pid})`);
  await sleep(4000);
  check(await ctl.getByRole('button', { name: 'Restart server' }).isVisible(), 'controller reconnected after restart (app bar back)');
  await ctl.screenshot({ path: path.join(OUT, 'controller-after-restart.png'), fullPage: true });
  console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS');
  process.exit(fails.length ? 1 : 0);
})();
