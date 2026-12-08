// Airbender Arrow — local web server — v1.5.0 — 2026-12-07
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
};
const DEFAULTS = { ...Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, v[0]])), color: '#58b7ff', outline: true, mirror: false, bald: true, arrow: true, skinPick: false, skinColor: '#c8a090' };

function clean(input, base) {
  const out = { ...base };
  for (const [k, [, lo, hi]] of Object.entries(NUMBERS)) {
    if (k in input && Number.isFinite(+input[k])) out[k] = Math.min(hi, Math.max(lo, +input[k]));
  }
  for (const k of ['color', 'skinColor']) if (typeof input[k] === 'string' && /^#?[0-9a-f]{6}$/i.test(input[k])) out[k] = '#' + input[k].replace('#', '').toLowerCase();
  for (const k of ['outline', 'mirror', 'bald', 'arrow', 'skinPick']) if (typeof input[k] === 'boolean') out[k] = input[k];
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
  if (url.pathname === '/api/snapshot') {
    if (url.searchParams.has('request')) { broadcast('snapshot-request', {}); res.writeHead(204).end(); return; }
    if (req.method === 'POST') {
      const chunks = []; req.on('data', (d) => chunks.push(d));
      req.on('end', () => { if (!chunks.length) { res.writeHead(400).end(); return; } snapshot = Buffer.concat(chunks); snapshotAt = Date.now(); broadcast('snapshot', { at: snapshotAt }); res.writeHead(204).end(); });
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
