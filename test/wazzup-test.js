// WAZZZUP! on one recorded pose, for each scene/maker. node wazzup-test.js <pose.jpg> <out dir>
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs'); const { execFileSync } = require('child_process');
(async () => {
  const live = (await (await fetch('http://127.0.0.1:10877/api/settings')).json()).settings;
  const out = path.resolve(process.argv[3]); fs.mkdirSync(out, { recursive: true });
  const y4m = path.join(out, 'pose.y4m');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-i', path.resolve(process.argv[2]), '-t', '2', '-r', '15', '-vf', 'scale=1280:720', '-pix_fmt', 'yuv420p', y4m]);
  const cases = [['2d-ours', { anime: true, face3d: false, model2d: 'ours' }], ['2d-codex', { anime: true, face3d: false, model2d: 'codex' }], ['2d-fable', { anime: true, face3d: false, model2d: 'fable' }],
    ['3d-ours', { anime: false, face3d: true, model3d: 'ours' }], ['3d-codex', { anime: false, face3d: true, model3d: 'codex' }], ['mirrored-2d', { anime: true, face3d: false, model2d: 'ours', mirror: true }], ['3d-fable', { anime: false, face3d: true, model3d: 'fable' }]];
  for (const [name, o] of cases) {
    const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${y4m}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.route('**/api/settings', (r) => r.fulfill({ json: { settings: { ...live, bald: false, animeHair: 'bald', fxGlow: false, fxWind: false, ...o } } }));
    await p.route('**/api/events**', (r) => r.abort());
    await p.goto('http://127.0.0.1:10877/?w=1280&h=720');
    await p.waitForFunction(() => window.__arrow?.faces > 3, null, { timeout: 30000 }).catch(() => {});
    await p.evaluate(() => window.__fx.wazzup(performance.now()));
    await p.waitForTimeout(1200);
    await p.screenshot({ path: path.join(out, name + '.png') });
    console.log(name, errs.length ? errs : 'ok');
    await b.close();
  }
  fs.unlinkSync(y4m);
})();
