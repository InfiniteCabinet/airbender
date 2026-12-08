// Renders a scene on each recorded pose picture (Jeff's live settings + OVERRIDE), one page per pose.
// node pose-render.js <session dir> <out dir>   env OVERRIDE='{"face3d":true}'
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
(async () => {
  const dir = path.resolve(process.argv[2]); const out = path.resolve(process.argv[3]); fs.mkdirSync(out, { recursive: true });
  const live = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const test = { ...live, ...JSON.parse(process.env.OVERRIDE || '{}') };
  const shots = fs.readdirSync(dir).filter((f) => /^\d\d-[a-z-]+\.jpg$/.test(f) && !f.endsWith('-b.jpg'));
  const b0 = null;
  for (const f of shots) {
    const y4m = path.join(out, f.replace('.jpg', '.y4m'));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-i', path.join(dir, f), '-t', '2', '-r', '15', '-vf', 'scale=1280:720', '-pix_fmt', 'yuv420p', y4m]);
    const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.route('**/api/settings', (r) => r.fulfill({ json: { settings: test } }));
    await p.route('**/api/events**', (r) => r.abort());
    await p.goto('http://127.0.0.1:10877/?w=1280&h=720');
    await p.waitForTimeout(+process.env.WAIT || 7000);
    const s = await p.evaluate(() => ({ faces: window.__arrow.faces, frames: window.__arrow.frames, f3: window.__arrow.f3, tongueRaw: window.__arrow.tongueRaw, tongue: window.__arrow.blend?.tongueOut }));
    const lm = await p.evaluate(() => ({ lms: window.__arrow.lms, blend: window.__arrow.blend }));
    if (lm.lms) fs.writeFileSync(path.join(out, f.replace('.jpg', '.json')), JSON.stringify(lm)); // landmarks for the 2D studio
    await p.screenshot({ path: path.join(out, f.replace('.jpg', '.png')) });
    console.log(f, JSON.stringify(s), errs.length ? errs : '');
    await b.close(); fs.unlinkSync(y4m);
  }
})();
