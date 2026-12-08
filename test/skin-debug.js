// Debug: compare the face-mode skin colour with plain pixels on the face (CDP :38879) — 2026-12-08
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.connectOverCDP('http://127.0.0.1:38879');
  const page = b.contexts()[0].pages().find((p) => p.url().includes('bridge='));
  const r = await page.evaluate(async () => {
    const { faceSkinMode } = await import('/skin.js');
    const video = document.querySelector('video');
    const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 });
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(video, 0, 0, 1280, 720);
    const lms = window.__arrow.lms;
    const px = (i) => { const d = g.getImageData(Math.round(lms[i].x * 1280), Math.round(lms[i].y * 720), 1, 1).data; return [d[0], d[1], d[2]]; };
    return { mode: faceSkinMode(g, lms, 1280, 720).map(Math.round), cheekL: px(50), cheekR: px(280), forehead: px(151), nose: px(1), chin: px(152), pageSkin: window.__arrow.skin,
      vw: video.videoWidth, vh: video.videoHeight, lm1: [lms[1].x, lms[1].y] };
  });
  console.log(JSON.stringify(r));
  process.exit(0);
})();
