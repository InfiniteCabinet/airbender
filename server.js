// Airbender Arrow for OBS — local web server — v1.0.0 — 2026-12-07
// OBS only lets a Browser Source use the webcam when the page comes from localhost,
// so this serves ./web on http://127.0.0.1:10877 (local machine only).
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = +process.env.ARROW_PORT || 10877;
const ROOT = path.join(__dirname, 'web');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream', '.css': 'text/css',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.json': 'application/json',
};

http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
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
