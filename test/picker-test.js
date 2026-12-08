const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + path.join(__dirname, 'face.y4m')] });
  const v = await b.newPage({ viewport: { width: 960, height: 540 } }); await v.goto('http://127.0.0.1:10877/?w=960&h=540'); await v.waitForTimeout(5000);
  const p = await b.newPage({ viewport: { width: 420, height: 640 } });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://127.0.0.1:10877/controller/'); await p.waitForSelector('nav');
  console.log('badge:', (await p.textContent('.live')).trim());
  console.log('arrow toggle on Position:', await p.isVisible('text=Show the arrow'));
  await p.click('nav button:has-text("Bald")');
  console.log('bald tab scrolls:', await p.evaluate(() => document.documentElement.scrollHeight > innerHeight));
  await p.screenshot({ path: path.join(__dirname, 'ctl-Bald2.png') });
  await p.click('text=Pick from picture');
  await p.waitForSelector('.picker img', { timeout: 8000 }).catch(() => {});
  console.log('picker text:', await p.textContent('.picker p'));
  await p.screenshot({ path: path.join(__dirname, 'ctl-picker.png') });
  const img = await p.$('.picker img');
  if (img) { const bb = await img.boundingBox(); await p.mouse.click(bb.x + bb.width * 0.37, bb.y + bb.height * 0.33); await p.waitForTimeout(400); }
  const s = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  console.log('after pick:', s.skinPick, s.skinColor, 'errors', JSON.stringify(errs));
  await v.waitForTimeout(1500); await v.screenshot({ path: path.join(__dirname, 'picked-viewer.png') });
  await fetch('http://127.0.0.1:10877/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ skinPick: false }) });
  await b.close();
})();

