"""Airbender - v1.0.0 - 2026-12-07

The installable Airbender app. No OBS, no Node. One process does everything:
  * serves the effect page and the controller on http://127.0.0.1:38877 (settings API + live events,
    the same API as server.js, so the page and controller run unchanged)
  * runs the effect page in a hidden Microsoft Edge window (Edge is on every Windows 10/11 PC);
    the page reads the webcam, tracks the face and draws the arrow / bald head / faces
  * receives each finished frame over a local WebSocket and sends it to the virtual camera
    named "Airbender" (the installer registers it), which Zoom, Meet, Discord and others can pick
  * shows a tray icon: Open controller / Quit. The controller opens in its own small window.

Usage:  Airbender.exe                 start (or, if already running, open the controller)
        Airbender.exe --background    start without opening the controller (sign-in start)
        Airbender.exe --controller    open the controller (starts Airbender if needed)
        Airbender.exe --quit          stop a running Airbender
"""
from __future__ import annotations

import argparse
import asyncio
import ctypes
import io
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from PIL import Image, ImageDraw, ImageFont

VERSION = '1.1.0'
PORT = 38877           # app web server (the OBS/dev server.js uses 10877, so both can run)
WS_PORT = 38878        # frames from the effect page
CAMERA_NAME = 'Airbender'
W, H = 1280, 720
CREATE_NO_WINDOW = 0x08000000

RES = getattr(sys, '_MEIPASS', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WEB = os.path.join(RES, 'web')
DATA = os.path.join(os.environ.get('LOCALAPPDATA') or os.path.expanduser('~'), 'Airbender')
os.makedirs(DATA, exist_ok=True)
SETTINGS_FILE = os.path.join(DATA, 'settings.json')
APP_FILE = os.path.join(DATA, 'app.json')
LOG = os.path.join(DATA, 'airbender.log')
BASE = f'http://127.0.0.1:{PORT}'
PAGE_EXTRA = ['']  # testing: extra page parameters, e.g. &src=_test/face.mp4
TEST_VIDEO = ['']  # testing: a video file served at /api/test-video and used instead of the webcam


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(f'{time.strftime("%Y-%m-%d %H:%M:%S")} {msg}\n')
    except OSError:
        pass


# ---------------------------------------------------------------- settings (port of server.js)
NUMBERS = {
    'lift': [0, -1, 1], 'shift': [0, -0.5, 0.5], 'tilt': [0, -30, 30], 'width': [1.3, 0.2, 3],
    'head': [1, 0.2, 3], 'headLength': [1, 0.2, 3], 'tail': [0.76, 0, 1.5], 'opacity': [0.76, 0, 1],
    'glow': [2.15, 0, 4], 'smooth': [2.5, 0.1, 5], 'domeSize': [1.08, 0.7, 1.5], 'baldFill': [1, 0, 1],
    'skinBrightness': [0.14, -1, 1], 'skinWarmth': [0.02, -1, 1], 'shine': [0.44, 0, 1],
    'animeSize': [1.1, 0.6, 1.6], 'animeLine': [1, 0.3, 2.5],
    'captionX': [0.5, 0, 1], 'captionY': [0.93, 0, 1], 'captionSize': [1, 0.3, 4],
}
BOOLS = ['outline', 'mirror', 'bald', 'arrow', 'skinPick', 'anime', 'eyeAuto', 'face3d', 'fxGlow', 'fxWind', 'fxBlast', 'caption']
COLORS = ['color', 'skinColor', 'hairColor', 'eyeColor', 'captionColor']
CAPTION_TEXT = 'no GCM tokens were spent in the making of this plug-in'
DEFAULTS = {**{k: v[0] for k, v in NUMBERS.items()}, 'color': '#58b7ff', 'outline': True, 'mirror': False, 'bald': True,
            'arrow': True, 'skinPick': False, 'skinColor': '#c8a090', 'face3d': False, 'model3d': 'fable', 'model2d': 'fable',
            'fxGlow': False, 'fxWind': False, 'fxBlast': False, 'anime': False, 'animeHair': 'spiky', 'hairColor': '#3b2a26',
            'eyeColor': '#3f7fd8', 'eyeAuto': True,
            'caption': False, 'captionText': CAPTION_TEXT, 'captionColor': '#ffffff'}


def clean(inp, base):
    out = dict(base)
    if not isinstance(inp, dict):
        return out
    for k, (_, lo, hi) in NUMBERS.items():
        v = inp.get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float('inf'):
            out[k] = min(hi, max(lo, float(v)))
    if inp.get('animeHair') in ('spiky', 'short', 'bald'):
        out['animeHair'] = inp['animeHair']
    w = inp.get('wazzupAt')
    if isinstance(w, (int, float)) and not isinstance(w, bool) and w > 0:
        out['wazzupAt'] = w
    for k in ('model3d', 'model2d'):
        if inp.get(k) in ('ours', 'fable', 'codex', 'grok'):
            out[k] = inp[k]
    for k in COLORS:
        v = inp.get(k)
        if isinstance(v, str) and len(v.lstrip('#')) == 6 and all(c in '0123456789abcdefABCDEF' for c in v.lstrip('#')):
            out[k] = '#' + v.lstrip('#').lower()
    for k in BOOLS:
        if isinstance(inp.get(k), bool):
            out[k] = inp[k]
    if isinstance(inp.get('captionText'), str):
        out['captionText'] = inp['captionText'][:200]
    return out


def load_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return default


def save_json(path, data):
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2)
    os.replace(tmp, path)


class State:
    def __init__(self):
        self.lock = threading.Lock()
        self.settings = clean(load_json(SETTINGS_FILE, {}), DEFAULTS)
        app = load_json(APP_FILE, {})
        self.camera = app.get('camera', '') if isinstance(app.get('camera'), str) else ''
        self.cameras: list[str] = []
        self.vcam = {'ok': False, 'name': CAMERA_NAME, 'error': 'Loading…'}
        self.page_fps = 0.0
        self.clients: list[tuple[queue.Queue, str]] = []
        self.snapshot: bytes | None = None
        self.quit = threading.Event()
        self.paused = False
        self.page_error = ''
        self.preview_jpeg: bytes | None = None
        self.preview_clients = 0
        self.restart_page = threading.Event()

    def app_info(self):
        return {'app': True, 'version': VERSION, 'camera': self.camera, 'cameras': self.cameras,
                'vcam': self.vcam, 'pageFps': round(self.page_fps, 1), 'paused': self.paused, 'pageError': self.page_error, 'pid': os.getpid()}

    def broadcast(self, event, data):
        msg = f'event: {event}\ndata: {json.dumps(data)}\n\n'.encode()
        with self.lock:
            for q, _ in self.clients:
                q.put(msg)

    def viewers(self):
        with self.lock:
            return sum(1 for _, r in self.clients if r == 'viewer')


S = State()

TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm',
         '.task': 'application/octet-stream', '.tflite': 'application/octet-stream', '.css': 'text/css', '.json': 'application/json',
         '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8'}


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # Windows would let a second process share the port: we need the bind to fail
    daemon_threads = True


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def reply(self, code, body=b'', ctype='application/json', extra=None):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if body and self.command != 'HEAD':
            self.wfile.write(body)

    def body(self, limit=100_000):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(min(n, limit)) if n else b''

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        p = u.path
        if p == '/api/settings':
            return self.reply(200, json.dumps({'settings': S.settings, 'defaults': DEFAULTS, 'ranges': NUMBERS}).encode())
        if p == '/api/app':
            return self.reply(200, json.dumps(S.app_info()).encode())
        if p == '/api/troubleshoot':
            import camera_doctor
            return self.reply(200, json.dumps({'users': camera_doctor.camera_users(), **S.app_info()}).encode())
        if p == '/api/snapshot':
            if not S.snapshot:
                return self.reply(404, b'no snapshot yet', 'text/plain')
            return self.reply(200, S.snapshot, 'image/jpeg')
        if p == '/api/preview.mjpg':
            return self.preview_stream()
        if p == '/api/test-video' and TEST_VIDEO[0]:  # testing only (--test-video)
            with open(TEST_VIDEO[0], 'rb') as fh:
                return self.reply(200, fh.read(), 'video/mp4')
        if p in ('/preview', '/preview/'):
            return self.reply(200, PREVIEW_HTML.encode(), 'text/html; charset=utf-8')
        if p == '/api/events':
            return self.events(urllib.parse.parse_qs(u.query).get('role', [''])[0])
        return self.static(p)

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        p, qs = u.path, urllib.parse.parse_qs(u.query)
        if p == '/api/settings':
            try:
                b = json.loads(self.body() or b'{}')
            except ValueError:
                return self.reply(400, b'bad json', 'text/plain')
            S.settings = dict(DEFAULTS) if b.get('reset') else clean(b, S.settings)
            save_json(SETTINGS_FILE, S.settings)
            S.broadcast('settings', S.settings)
            return self.reply(200, json.dumps({'settings': S.settings, 'defaults': DEFAULTS, 'ranges': NUMBERS}).encode())
        if p == '/api/snapshot':
            if 'request' in qs:
                S.broadcast('snapshot-request', {})
                return self.reply(204)
            data = self.body(8 * 1024 * 1024)
            if not data:
                return self.reply(400)
            S.snapshot = data
            S.broadcast('snapshot', {'at': int(time.time() * 1000)})
            return self.reply(204)
        if p == '/api/cameras':  # the effect page reports the webcams it can see
            try:
                cams = [c for c in json.loads(self.body() or b'[]') if isinstance(c, str)][:20]
            except ValueError:
                cams = []
            if cams != S.cameras:
                S.cameras = cams
                S.broadcast('app', S.app_info())
            return self.reply(204)
        if p == '/api/app':
            try:
                b = json.loads(self.body() or b'{}')
            except ValueError:
                b = {}
            if isinstance(b.get('paused'), bool) and b['paused'] != S.paused:
                S.paused = b['paused']
                log('paused' if S.paused else 'resumed')
                S.restart_page.set()
                S.broadcast('app', S.app_info())
            if b.get('restart') is True:
                log('restart requested')
                S.restart_page.set()
            if isinstance(b.get('camera'), str) and b['camera'] != S.camera:
                S.camera = b['camera'][:200]
                save_json(APP_FILE, {'camera': S.camera})
                S.restart_page.set()
                S.broadcast('app', S.app_info())
            return self.reply(200, json.dumps(S.app_info()).encode())
        if p == '/api/page-error':  # the effect page could not start (webcam busy, refused, none)
            try:
                S.page_error = str(json.loads(self.body() or b'{}').get('error') or '')[:300]
            except ValueError:
                S.page_error = 'The effect page could not start.'
            log(f'page error: {S.page_error!r}')
            S.broadcast('app', S.app_info())
            return self.reply(204)
        if p == '/api/test-video' and TEST_VIDEO[0]:
            return self.reply(404)
        if p == '/api/close-app':  # troubleshooting: end an app that holds the webcam
            import camera_doctor
            try:
                path = str(json.loads(self.body() or b'{}').get('path') or '')
            except ValueError:
                path = ''
            n = camera_doctor.close_app(path) if path else 0
            log(f'closed {n} process(es) of {path}')
            if n:
                S.restart_page.set()
            return self.reply(200, json.dumps({'closed': n}).encode())
        if p == '/api/reset-camera-service':
            import camera_doctor
            ok = camera_doctor.reset_camera_service()
            log(f'camera service reset requested: {ok}')
            if ok:
                threading.Timer(8, S.restart_page.set).start()
            return self.reply(200, json.dumps({'started': ok}).encode())
        if p == '/api/open-privacy':
            import camera_doctor
            camera_doctor.open_privacy_settings()
            return self.reply(204)
        if p == '/api/open-preview':
            threading.Thread(target=open_preview, daemon=True).start()
            return self.reply(204)
        if p == '/api/open-controller':
            threading.Thread(target=open_controller, daemon=True).start()
            return self.reply(204)
        if p == '/api/restart-app':  # controller's Restart server: a fresh process takes over
            self.reply(204)
            RESTART[0] = True
            S.quit.set()
            return
        if p == '/api/quit':
            self.reply(204)
            S.quit.set()
            return
        return self.reply(404, b'not found', 'text/plain')

    def events(self, role):
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Connection', 'keep-alive')
        self.end_headers()
        q: queue.Queue = queue.Queue()
        entry = (q, 'viewer' if role == 'viewer' else 'controller')
        with S.lock:
            S.clients.append(entry)
        q.put(f'event: settings\ndata: {json.dumps(S.settings)}\n\n'.encode())
        q.put(f'event: app\ndata: {json.dumps(S.app_info())}\n\n'.encode())
        S.broadcast('clients', {'viewers': S.viewers()})
        try:
            while not S.quit.is_set():
                try:
                    msg = q.get(timeout=20)
                except queue.Empty:
                    msg = b': ping\n\n'
                self.wfile.write(msg)
                self.wfile.flush()
        except OSError:
            pass
        finally:
            with S.lock:
                if entry in S.clients:
                    S.clients.remove(entry)
            S.broadcast('clients', {'viewers': S.viewers()})
        self.close_connection = True

    def preview_stream(self):
        self.send_response(200)
        self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        S.preview_clients += 1
        last = None
        try:
            while not S.quit.is_set():
                j = S.preview_jpeg
                if j is not None and j is not last:
                    self.wfile.write(b'--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ' + str(len(j)).encode() + b'\r\n\r\n' + j + b'\r\n')
                    self.wfile.flush()
                    last = j
                time.sleep(1 / 15)
        except OSError:
            pass
        finally:
            S.preview_clients -= 1
        self.close_connection = True

    def static(self, p):
        rel = urllib.parse.unquote(p)
        if rel.endswith('/'):
            rel += 'index.html'
        f = os.path.normpath(os.path.join(WEB, rel.lstrip('/')))
        if not f.startswith(os.path.normpath(WEB) + os.sep):
            return self.reply(403, b'', 'text/plain')
        if not os.path.isfile(f):
            return self.reply(404, b'not found', 'text/plain')
        with open(f, 'rb') as fh:
            data = fh.read()
        self.reply(200, data, TYPES.get(os.path.splitext(f)[1].lower(), 'application/octet-stream'), {'Cache-Control': 'no-cache'})


# ---------------------------------------------------------------- frames from the page
latest = {'frame': None, 'n': 0, 'at': 0.0}
SESSION = os.urandom(8).hex()  # only the page this process started may feed the camera


def ws_thread():
    import websockets

    async def handler(ws):
        if getattr(getattr(ws, 'request', None), 'path', '') != '/' + SESSION:
            await ws.close(1008, 'not this session')  # a stray page from another run
            return
        PAGE_SEEN[0] = time.time()
        log('page connected')
        async for msg in ws:
            if isinstance(msg, (bytes, bytearray)):
                try:
                    img = Image.open(io.BytesIO(msg)).convert('RGB')
                except Exception:
                    continue
                if img.size != (W, H):
                    img = img.resize((W, H), Image.BILINEAR)
                latest['frame'], latest['at'] = np.asarray(img), time.monotonic()
                latest['n'] += 1
            elif isinstance(msg, str) and '"fps"' in msg:
                try:
                    S.page_fps = float(json.loads(msg).get('fps') or 0)
                except Exception:
                    pass
        log('page disconnected')

    async def main():
        async with websockets.serve(handler, '127.0.0.1', WS_PORT, max_size=16 * 1024 * 1024):
            await asyncio.get_running_loop().run_in_executor(None, S.quit.wait)

    asyncio.run(main())


def font(size):
    for name in ('segoeuib.ttf', 'segoeui.ttf', 'arial.ttf'):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def status_frame(text):
    img = Image.new('RGB', (W, H), (14, 20, 30))
    d = ImageDraw.Draw(img)
    big, small = font(56), font(30)
    lines = text.split('\n')
    y = H // 2 - 40 * len(lines)
    for i, line in enumerate(lines):
        f = big if i == 0 else small
        tw = d.textlength(line, font=f)
        d.text(((W - tw) / 2, y), line, font=f, fill=(143, 208, 255) if i == 0 else (220, 228, 240))
        y += 80 if i == 0 else 46
    return np.asarray(img)


# ---------------------------------------------------------------- Edge windows
def find_edge():
    for p in (os.path.expandvars(r'%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe'),
              os.path.expandvars(r'%ProgramFiles%\Microsoft\Edge\Application\msedge.exe'),
              shutil.which('msedge') or ''):
        if p and os.path.exists(p):
            return p
    return None


def page_args(edge):
    url = f'{BASE}/?bridge={WS_PORT}/{SESSION}&cam={urllib.parse.quote(S.camera)}&w={W}&h={H}&app=1{PAGE_EXTRA[0]}'
    return [edge, f'--app={url}', '--window-position=-32000,-32000', f'--window-size={W},{H}',
            f'--user-data-dir={os.path.join(DATA, "engine")}', '--use-fake-ui-for-media-stream',
            '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
            '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check',
            *(['--remote-debugging-port=38879'] if os.environ.get('AIRBENDER_DEBUG') else [])]


PREVIEW_HTML = '''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Airbender preview</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>html,body{margin:0;height:100%;background:#0e141e;color:#cfe9ff;font:14px "Segoe UI",sans-serif}
body{display:flex;flex-direction:column}p{margin:8px 12px}img{flex:1;min-height:0;width:100%;object-fit:contain}</style></head>
<body><p>This is what Zoom, Teams or Meet see from the camera named <b>Airbender</b>.</p>
<img src="/api/preview.mjpg" alt="Airbender camera output"></body></html>'''


def open_app_window(path, size):
    edge = find_edge()
    url = BASE + path
    if not edge:
        webbrowser.open(url)
        return
    subprocess.Popen([edge, f'--app={url}', f'--window-size={size}', f'--user-data-dir={os.path.join(DATA, "controller")}',
                      '--no-first-run', '--no-default-browser-check'],
                     creationflags=CREATE_NO_WINDOW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def open_preview():
    open_app_window('/preview', '960,600')


def open_controller():
    edge = find_edge()
    url = f'{BASE}/controller/'
    if not edge:
        webbrowser.open(url)
        return
    subprocess.Popen([edge, f'--app={url}', '--window-size=440,900', f'--user-data-dir={os.path.join(DATA, "controller")}',
                      '--no-first-run', '--no-default-browser-check'],
                     creationflags=CREATE_NO_WINDOW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class _JobLimits(ctypes.Structure):
    _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64), ('LimitFlags', ctypes.c_uint32),
                ('MinimumWorkingSetSize', ctypes.c_size_t), ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', ctypes.c_uint32),
                ('Affinity', ctypes.c_size_t), ('PriorityClass', ctypes.c_uint32), ('SchedulingClass', ctypes.c_uint32),
                ('IoCounters', ctypes.c_uint64 * 6), ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t),
                ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]


def kill_with_me_job():
    """A Windows job that ends the hidden Edge (and all its helpers) whenever Airbender ends, even if it is killed."""
    k32 = ctypes.windll.kernel32
    k32.CreateJobObjectW.restype = ctypes.c_void_p
    job = k32.CreateJobObjectW(None, None)
    info = _JobLimits()
    info.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    k32.SetInformationJobObject(ctypes.c_void_p(job), 9, ctypes.byref(info), ctypes.sizeof(info))
    return job


JOB = [None]


PAGE_SEEN = [0.0]  # when the effect page last connected its frame socket


def engine_thread():
    edge = find_edge()
    if not edge:
        S.vcam = {'ok': False, 'name': CAMERA_NAME, 'error': 'Microsoft Edge is not installed. Airbender needs it.'}
        log('Edge not found')
        return
    browser = None
    started = 0.0
    tries = 0
    while not S.quit.is_set():
        # watchdog: a page that never connects (webcam open hung, first-run Edge stall) is restarted,
        # backing off 30 s, 60 s, 90 s... so a truly broken webcam is not hammered
        if (browser is not None and not S.paused and not S.page_error and PAGE_SEEN[0] < started
                and time.time() - started > 30 * (tries + 1)):
            tries += 1
            log(f'effect page did not connect in {int(time.time() - started)} s: restarting it (try {tries})')
            S.restart_page.set()
        if PAGE_SEEN[0] >= started:
            tries = 0
        if S.paused:  # free the webcam while paused
            if browser is not None and browser.poll() is None:
                browser.kill()
                browser.wait(5)
                log('effect page stopped (paused)')
            browser = None
            S.restart_page.clear()
        elif browser is None or browser.poll() is not None or S.restart_page.is_set():
            if browser is not None and browser.poll() is None:
                browser.kill()
                browser.wait(5)
            S.restart_page.clear()
            latest['frame'] = None
            S.page_error = ''
            started = time.time()
            browser = subprocess.Popen(page_args(edge), creationflags=CREATE_NO_WINDOW,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            try:
                if JOB[0] is None:
                    JOB[0] = kill_with_me_job()
                ctypes.windll.kernel32.AssignProcessToJobObject(ctypes.c_void_p(JOB[0]), ctypes.c_void_p(int(browser._handle)))
            except Exception as e:
                log(f'job object: {e}')
            log(f'effect page started (camera "{S.camera or "first"}")')
        S.quit.wait(1)
    if browser and browser.poll() is None:
        browser.kill()


def vcam_thread():
    import pyvirtualcam
    cam = None
    while not S.quit.is_set() and cam is None:
        try:
            cam = pyvirtualcam.Camera(width=W, height=H, fps=30, fmt=pyvirtualcam.PixelFormat.RGB,
                                      backend='unitycapture', device=CAMERA_NAME)
            S.vcam = {'ok': True, 'name': CAMERA_NAME, 'error': ''}
            log(f'virtual camera: {cam.device}')
        except Exception as e:
            S.vcam = {'ok': False, 'name': CAMERA_NAME,
                      'error': f'The "{CAMERA_NAME}" camera is not installed. Run the Airbender installer again. ({e})'}
            log(f'virtual camera not available: {e}')
            S.broadcast('app', S.app_info())
            S.quit.wait(10)
    if cam is None:
        return
    S.broadcast('app', S.app_info())
    n = 0
    try:
        while not S.quit.is_set():
            f = latest['frame']
            if S.paused:
                out = status_frame('Airbender is paused\nResume it in the Airbender controller')
            elif S.page_error:
                out = status_frame('Webcam problem\n' + S.page_error)
            elif f is None:
                out = status_frame('Loading…\nAirbender is starting the webcam')
            elif time.monotonic() - latest['at'] > 3:
                out = status_frame('Webcam paused\nIs another app using the webcam?\nPick a webcam in the Airbender controller')
            else:
                out = f[:, ::-1] if S.settings.get('mirror') else f
            out = np.ascontiguousarray(out)
            cam.send(out)
            n += 1
            if S.preview_clients and n % 2 == 0:  # preview window: about 15 fps
                buf = io.BytesIO()
                Image.fromarray(out).save(buf, 'JPEG', quality=80)
                S.preview_jpeg = buf.getvalue()
            cam.sleep_until_next_frame()
    finally:
        cam.close()


# ---------------------------------------------------------------- tray icon
def tray_image(size=64):
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = size / 64
    d.ellipse([2 * s, 2 * s, 62 * s, 62 * s], fill=(14, 28, 44, 255))
    d.rectangle([26 * s, 6 * s, 38 * s, 30 * s], fill=(88, 183, 255, 255))
    d.polygon([(12 * s, 28 * s), (52 * s, 28 * s), (32 * s, 58 * s)], fill=(88, 183, 255, 255))
    return img


def run_tray():
    import pystray
    menu = pystray.Menu(
        pystray.MenuItem('Open Airbender controller', lambda: open_controller(), default=True),
        pystray.MenuItem('Preview (what Zoom sees)', lambda: open_preview()),
        pystray.MenuItem(f'Camera name in Zoom/Meet: {CAMERA_NAME}', None, enabled=False),
        pystray.MenuItem('Quit Airbender', lambda: S.quit.set()),
    )
    icon = pystray.Icon('Airbender', tray_image(), f'Airbender {VERSION}', menu)
    threading.Thread(target=lambda: (S.quit.wait(), icon.stop()), daemon=True).start()
    icon.run()


RESTART = [False]


def relaunch_after_exit():
    """Start a new Airbender that waits for this process to end (ports, camera and Edge freed)."""
    me = [sys.executable] if getattr(sys, 'frozen', False) else [sys.executable, os.path.abspath(__file__)]
    subprocess.Popen(me + ['--background', '--after', str(os.getpid())], creationflags=CREATE_NO_WINDOW,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)


def wait_for_pid(pid, seconds=20):
    h = ctypes.windll.kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if h:
        ctypes.windll.kernel32.WaitForSingleObject(h, int(seconds * 1000))
        ctypes.windll.kernel32.CloseHandle(h)


def ask_running(path):
    try:
        urllib.request.urlopen(urllib.request.Request(BASE + path, data=b'', method='POST'), timeout=3).read()
        return True
    except Exception:
        return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--background', action='store_true')
    ap.add_argument('--controller', action='store_true')
    ap.add_argument('--quit', action='store_true')
    ap.add_argument('--preview', action='store_true', help='open the preview window (starts Airbender if needed)')
    ap.add_argument('url', nargs='?', help='airbender://start | airbender://controller | airbender://preview (links in the controller)')
    ap.add_argument('--no-tray', action='store_true', help='testing: run until --quit')
    ap.add_argument('--page-extra', default='', help='testing: extra effect-page parameters')
    ap.add_argument('--test-video', default='', help='testing: use this video file instead of the webcam')
    ap.add_argument('--after', type=int, default=0, help='restart: wait for this process to exit first')
    a = ap.parse_args()
    if a.after:
        wait_for_pid(a.after)
    PAGE_EXTRA[0] = a.page_extra
    if a.test_video:
        TEST_VIDEO[0] = os.path.abspath(a.test_video)
        PAGE_EXTRA[0] += '&src=/api/test-video'
    if a.url and a.url.lower().startswith('airbender:'):
        what = a.url.split(':', 1)[1].strip('/').lower()
        a.preview = what.startswith('preview')
        a.controller = what.startswith('controller')

    httpd = None
    for _ in range(20 if a.after else 1):  # after a restart the old sockets can take a moment to close
        try:
            httpd = Server(('127.0.0.1', PORT), Handler)
            break
        except OSError:
            if a.after:
                time.sleep(0.5)
    if httpd is None:  # already running: hand over to it
        if a.quit:
            return 0 if ask_running('/api/quit') else 1
        if a.preview:
            ask_running('/api/open-preview')
        elif not a.background:
            ask_running('/api/open-controller')
        return 0
    if a.quit:
        httpd.server_close()
        return 0
    httpd.daemon_threads = True
    log(f'Airbender {VERSION} starting (web {WEB})')
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    threading.Thread(target=ws_thread, daemon=True).start()
    threading.Thread(target=vcam_thread, daemon=True).start()
    engine = threading.Thread(target=engine_thread, daemon=True)
    engine.start()
    if a.preview:
        open_preview()
    elif not a.background:
        open_controller()
    if a.no_tray:
        S.quit.wait()
    else:
        run_tray()
    S.quit.set()
    engine.join(10)
    httpd.shutdown()
    httpd.server_close()
    log('Airbender stopped' + (' (restarting)' if RESTART[0] else ''))
    if RESTART[0]:
        relaunch_after_exit()
    return 0


if __name__ == '__main__':
    sys.exit(main())
