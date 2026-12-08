// Airbender Arrow — local web server — v1.7.0 — 2026-12-07
// Serves ./web on http://127.0.0.1:10877 (local machine only). OBS only lets a Browser Source
// use the webcam when the page comes from localhost.
// Settings API (shared by the OBS page, the standalone app and the controller):
//   GET  /api/settings   current settings (JSON)
//   POST /api/settings   merge a partial JSON object, save to settings.json, push to everyone
//   GET  /api/events     Server-Sent Events: "settings" on every change, "clients" with viewer count
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = +process.env.ARROW_PORT || 10877;
const ROOT = path.join(__dirname, 'web');
const SETTINGS_FILE = path.join(__dirname, 'settings.json');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.css': 'text/css',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.json': 'application/json', '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml', '.png': 'image/png',
};

// name: [default, min, max]  (numbers) — colour and booleans handled separately
const NUMBERS = {
  lift: [0.5, -1, 1],         // arrow tip up/down, in forehead heights
  shift: [0, -0.5, 0.5],    // arrow left/right, in face widths
  tilt: [0, -30, 30],       // extra rotation, degrees
  width: [1.3, 0.2, 3],       // shaft thickness
  head: [1, 0.2, 3],        // arrowhead width
  headLength: [1.81, 0.2, 3],  // arrowhead length
  tail: [0.76, 0, 1.5],        // how far the shaft runs back over the head
  opacity: [0.76, 0, 1],
  glow: [2.15, 0, 4],
  smooth: [2.5, 0.1, 5],
  domeSize: [1.08, 0.7, 1.5],      // bald: size of the bald dome
  baldFill: [1, 0, 1],         // bald: hide hair sticking out past the dome
  skinBrightness: [0.14, -1, 1],
  skinWarmth: [0.02, -1, 1],
  shine: [0.44, 0, 1],
  animeSize: [1.1, 0.6, 1.6],     // anime head size
  animeLine: [1, 0.3, 2.5],     // anime outline thickness
  captionX: [0.5, 0, 1],        // caption line: centre across the picture
  captionY: [0.93, 0, 1],       // caption line: height (0 top, 1 bottom)
  captionSize: [1, 0.3, 4],     // caption line: font size
};
const DEFAULTS = { ...Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, v[0]])), color: '#58b7ff', outline: true, mirror: false, bald: true, arrow: true, skinPick: false, skinColor: '#c8a090',
  face3d: false, model3d: 'fable', model2d: 'fable', fxGlow: false, fxWind: false, fxBlast: false, anime: false, animeHair: 'spiky', hairColor: '#3b2a26', eyeColor: '#3f7fd8', eyeAuto: true,
  caption: false, captionText: 'no GCM tokens were spent in the making of this plug-in', captionColor: '#ffffff' };

function clean(input, base) {
  const out = { ...base };
  for (const [k, [, lo, hi]] of Object.entries(NUMBERS)) {
    if (k in input && Number.isFinite(+input[k])) out[k] = Math.min(hi, Math.max(lo, +input[k]));
  }
  if (['spiky', 'short', 'bald'].includes(input.animeHair)) out.animeHair = input.animeHair;
  if (Number.isFinite(+input.wazzupAt) && +input.wazzupAt > 0) out.wazzupAt = +input.wazzupAt; // WAZZZUP! button press time
  for (const k of ['model3d', 'model2d']) if (['ours', 'fable', 'codex', 'grok'].includes(input[k])) out[k] = input[k];
  for (const k of ['color', 'skinColor', 'hairColor', 'eyeColor', 'captionColor']) if (typeof input[k] === 'string' && /^#?[0-9a-f]{6}$/i.test(input[k])) out[k] = '#' + input[k].replace('#', '').toLowerCase();
  for (const k of ['outline', 'mirror', 'bald', 'arrow', 'skinPick', 'anime', 'eyeAuto', 'face3d', 'fxGlow', 'fxWind', 'fxBlast', 'caption']) if (typeof input[k] === 'boolean') out[k] = input[k];
  if (typeof input.captionText === 'string') out.captionText = input.captionText.slice(0, 200);
  return out;
}

// Hot reload: when files in web/ change, tell every open page to reload itself.
let reloadTimer = null;
try {
  fs.watch(ROOT, { recursive: true }, () => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => broadcast('reload', {}), 800);
  });
} catch { /* watching not supported: reload by hand */ }

let settings = DEFAULTS;
try { settings = clean(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')), DEFAULTS); } catch { /* first run */ }

let snapshot = null, snapshotAt = 0;
// Guided pose suite: the controller shows each instruction with a countdown; each pose is saved as
// test/poses/<session>/NN-<id>.jpg (plain camera picture) plus poses.json describing them.
const POSES = [
  ['straight', 'Look straight at the camera. Relaxed face. (This one is also the calibration shot.)'],
  ['turn-left', 'Turn your head to YOUR left, about a third of the way.'],
  ['turn-right', 'Turn your head to YOUR right, about a third of the way.'],
  ['far-left', 'Turn further to your left, as far as you comfortably can while the camera still sees your face.'],
  ['far-right', 'Turn further to your right, same amount.'],
  ['look-up', 'Tilt your chin up and look at the ceiling a little.'],
  ['look-down', 'Look down at your keyboard.'],
  ['tilt-left', 'Tilt your head toward your left shoulder.'],
  ['tilt-right', 'Tilt your head toward your right shoulder.'],
  ['eyes-closed', 'Close both eyes.'],
  ['wink', 'Wink: close only your left eye.'],
  ['eyes-side', 'Keep your head still and look to your left with just your eyes.'],
  ['brows-up', 'Raise your eyebrows high.'],
  ['mouth-open', 'Open your mouth wide, like saying \"ahh\".'],
  ['smile', 'Big smile.'],
  ['tongue', 'Stick your tongue out.'],
  ['talk', 'Talk normally: count out loud from one to five.'],
  ['lean-back', 'Lean back in your chair, hands behind your head.'],
  ['lean-in', 'Lean in close to the camera.'],
  ['hand', 'Put one hand near your face, like resting your chin on it.'],
  ['step-away', 'Step out of the picture (empty chair).'],
];
let poseRec = null; // { dir, i, n, shots: [] }
function poseStep() {
  if (!poseRec) return;
  if (poseRec.i >= POSES.length) {
    fs.writeFileSync(path.join(poseRec.dir, 'poses.json'), JSON.stringify(poseRec.shots, null, 2));
    broadcast('poses', { done: true, n: poseRec.n, dir: poseRec.dir }); poseRec = null; return;
  }
  const [id, text] = POSES[poseRec.i];
  let left = poseRec.i === 0 ? 5 : 4;
  const tick = () => {
    if (!poseRec) return;
    broadcast('poses', { step: poseRec.i + 1, total: POSES.length, id, text, left });
    if (left-- > 0) { setTimeout(tick, 1000); return; }
    const name = `${String(poseRec.i + 1).padStart(2, '0')}-${id}`;
    poseRec.want = name;
    broadcast('snapshot-request', {});
    setTimeout(() => { if (poseRec) { poseRec.want2 = name + '-b'; broadcast('snapshot-request', {}); } }, 400); // a second shot
    setTimeout(() => { poseRec.i++; poseStep(); }, 1100);
  };
  tick();
}
function savePose(buf) {
  if (!poseRec || !(poseRec.want || poseRec.want2)) return;
  const name = poseRec.want || poseRec.want2;
  if (poseRec.want) poseRec.want = null; else poseRec.want2 = null;
  fs.writeFile(path.join(poseRec.dir, name + '.jpg'), buf, () => {});
  poseRec.n++; poseRec.shots.push({ file: name + '.jpg', pose: name.replace(/^\d+-/, '').replace(/-b$/, '') });
}


const clients = new Set(); // { res, role }
function send(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }
function broadcast(event, data) { for (const c of clients) send(c.res, event, data); }
function viewerCount() { return [...clients].filter((c) => c.role === 'viewer').length; }

function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = '';
    req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(b || '{}')); } catch (e) { reject(e); } });
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/settings') {
    if (req.method === 'POST') {
      try {
        const body = await readBody(req);
        settings = body.reset ? { ...DEFAULTS } : clean(body, settings);
        fs.writeFile(SETTINGS_FILE, JSON.stringify(settings, null, 2), () => {});
        broadcast('settings', settings);
      } catch { res.writeHead(400).end('bad json'); return; }
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify({ settings, defaults: DEFAULTS, ranges: NUMBERS }));
    return;
  }
  // Snapshot for the controller's skin-colour picker: the controller asks, an arrow page uploads a JPEG.
  if (url.pathname === '/api/poses' && req.method === 'POST') {
    if (url.searchParams.has('stop')) { poseRec = null; broadcast('poses', { stopped: true }); res.writeHead(204).end(); return; }
    const dir = path.join(__dirname, 'test', 'poses', new Date().toISOString().replace(/[:.]/g, '-'));
    fs.mkdirSync(dir, { recursive: true });
    poseRec = { dir, i: 0, n: 0, shots: [] };
    broadcast('poses', { starting: true, total: POSES.length });
    setTimeout(poseStep, 1500);
    res.writeHead(204).end(); return;
  }
  if (url.pathname === '/api/snapshot') {
    if (url.searchParams.has('request')) { broadcast('snapshot-request', {}); res.writeHead(204).end(); return; }
    if (req.method === 'POST') {
      const chunks = []; req.on('data', (d) => chunks.push(d));
      req.on('end', () => { if (!chunks.length) { res.writeHead(400).end(); return; } snapshot = Buffer.concat(chunks);
        savePose(snapshot); snapshotAt = Date.now(); broadcast('snapshot', { at: snapshotAt }); res.writeHead(204).end(); });
      return;
    }
    if (!snapshot) { res.writeHead(404).end('no snapshot yet'); return; }
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' }).end(snapshot);
    return;
  }
  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    const c = { res, role: url.searchParams.get('role') === 'viewer' ? 'viewer' : 'controller' };
    clients.add(c);
    send(res, 'settings', settings);
    broadcast('clients', { viewers: viewerCount() });
    const ping = setInterval(() => res.write(': ping\n\n'), 25000); // keeps the connection open
    req.on('close', () => { clearInterval(ping); clients.delete(c); broadcast('clients', { viewers: viewerCount() }); });
    return;
  }

  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Airbender Arrow: http://127.0.0.1:${PORT}/`))
  .on('error', (e) => { console.error(e.message); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); });
