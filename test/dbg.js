const { chromium } = require('playwright'); const path=require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',`--use-file-for-fake-video-capture=${path.join(__dirname,'face.y4m')}`] });
  const p = await b.newPage({ viewport:{width:1280,height:720}});
  await p.goto('http://127.0.0.1:10877/?w=960&h=540&debug=1'); await p.waitForTimeout(6000);
  await p.screenshot({path:path.join(__dirname,'dbg.png'), clip:{x:300,y:0,width:500,height:300}});
  await b.close();
})();
