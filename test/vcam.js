const { chromium } = require('playwright'); const path=require('path');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream'] }).catch(() => chromium.launch({ args: ['--use-fake-ui-for-media-stream'] }));
  const p = await b.newPage({ viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:10877/index.html');  // any localhost page; we only use getUserMedia
  const r = await p.evaluate(async () => {
    for (const d of (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput')) { try { const s0 = await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:d.deviceId}}}); s0.getTracks().forEach(t=>t.stop()); break; } catch {} }
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
    const vc = cams.find(c=>/obs virtual/i.test(c.label));
    if (!vc) return {cams: cams.map(c=>c.label)};
    const s = await navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:vc.deviceId}, width:1920, height:1080}});
    document.body.innerHTML=''; const v=document.createElement('video'); v.srcObject=s; v.muted=true; v.style.cssText='position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#000'; document.body.appendChild(v); await v.play();
    await new Promise(r=>setTimeout(r,3000));
    const cv=document.createElement('canvas'); cv.width=v.videoWidth; cv.height=v.videoHeight; const x=cv.getContext('2d'); x.drawImage(v,0,0); const d=x.getImageData(0,0,cv.width,cv.height).data; let sum=0; for(let i=0;i<d.length;i+=4) sum+=d[i]+d[i+1]+d[i+2]; return {cams: cams.map(c=>c.label), size: v.videoWidth+'x'+v.videoHeight, mean: sum/(d.length/4)/3, png: cv.toDataURL('image/png')};
  });
  require('fs').writeFileSync(path.join(__dirname,'vcam-frame.png'), Buffer.from((r.png||',').split(',')[1],'base64')); delete r.png; console.log(JSON.stringify(r));
  await p.screenshot({path:path.join(__dirname,'vcam.png')}); await b.close();
})();


