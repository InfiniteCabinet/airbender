"""Airbender Arrow standalone camera (browser engine) - v1.7.0 - 2026-12-07

No OBS needed. Runs the same effect page OBS uses (arrow, bald, 2D face, 3D face) in a hidden
Microsoft Edge window, receives each finished frame over a local WebSocket and sends it to the
virtual camera that Zoom / Teams / Meet can pick ("OBS Virtual Camera": the driver ships with
OBS, but OBS itself does not run). The controller works exactly as with OBS.

Usage:  pythonw bridge_cam.py [--cam c922] [--width 1280 --height 720] [--no-preview] [--seconds N]
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SERVER = 'http://127.0.0.1:10877'
PORT = 10878
LOG = os.path.join(HERE, 'bridge_cam.log')
CREATE_NO_WINDOW = 0x08000000

latest = {'frame': None, 'n': 0, 'at': 0.0}
mirror = [False]
coaching = [False]  # guided pose test running: always mirrored so Jeff can follow the arrows


def log(msg):
    line = f'{time.strftime("%H:%M:%S")} {msg}'
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except OSError:
        pass


def find_edge():
    for p in (os.path.expandvars(r'%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe'),
              os.path.expandvars(r'%ProgramFiles%\Microsoft\Edge\Application\msedge.exe'),
              shutil.which('msedge') or ''):
        if p and os.path.exists(p):
            return p
    return None


def settings_thread():
    """Only the mirror setting matters here (the page draws everything else)."""
    while True:
        try:
            with urllib.request.urlopen(f'{SERVER}/api/events?role=controller', timeout=60) as r:
                ev = None
                for raw in r:
                    line = raw.decode('utf-8').rstrip('\r\n')
                    if line.startswith('event:'):
                        ev = line[6:].strip()
                    elif line.startswith('data:') and ev == 'settings':
                        mirror[0] = bool(json.loads(line[5:]).get('mirror'))
                    elif line.startswith('data:') and ev == 'poses':
                        d = json.loads(line[5:])
                        coaching[0] = not (d.get('done') or d.get('stopped'))
        except Exception:
            time.sleep(3)


def ws_thread():
    import websockets

    async def handler(ws):
        log('page connected')
        async for msg in ws:
            if isinstance(msg, (bytes, bytearray)):
                img = cv2.imdecode(np.frombuffer(msg, np.uint8), cv2.IMREAD_COLOR)
                if img is not None:
                    latest['frame'], latest['at'] = img, time.monotonic()
                    latest['n'] += 1
            elif isinstance(msg, str) and '\"fps\"' in msg:
                log(f'page speed: {msg}')
        log('page disconnected')

    async def main():
        async with websockets.serve(handler, '127.0.0.1', PORT, max_size=16 * 1024 * 1024):
            await asyncio.Future()

    asyncio.run(main())


def status_frame(w, h, text):
    img = np.zeros((h, w, 3), np.uint8)
    for i, line in enumerate(text.split('\n')):
        cv2.putText(img, line, (40, 80 + i * 50), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (255, 255, 255), 2, cv2.LINE_AA)
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cam', default='c922')
    ap.add_argument('--width', type=int, default=1280)
    ap.add_argument('--height', type=int, default=720)
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--seconds', type=float, default=0, help='stop after N seconds (testing)')
    ap.add_argument('--save', help='save the last frame (testing)')
    ap.add_argument('--page-extra', default='', help='extra URL parameters for the page (testing)')
    ap.add_argument('--headless', action='store_true', help='run the page in headless Edge (slower: no GPU)')
    ap.add_argument('--no-vcam', action='store_true', help='testing: no virtual camera')
    a = ap.parse_args()
    W, H = a.width, a.height
    title = 'Airbender Arrow - in Zoom/Teams pick "OBS Virtual Camera" - Esc to quit'

    threading.Thread(target=settings_thread, daemon=True).start()
    threading.Thread(target=ws_thread, daemon=True).start()

    edge = find_edge()
    if not edge:
        log('Microsoft Edge not found')
        return 2
    profile = tempfile.mkdtemp(prefix='airbender-edge-')
    url = f'{SERVER}/?bridge={PORT}&cam={a.cam}&w={W}&h={H}{a.page_extra}'
    browser = subprocess.Popen([
        edge, *(['--headless=new', url] if a.headless else [f'--app={url}', '--window-position=-32000,-32000']), f'--user-data-dir={profile}', '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
        '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check', f'--window-size={W},{H}',
    ], creationflags=CREATE_NO_WINDOW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    log(f'page: {url}')

    import pyvirtualcam

    class NoCam:
        device = 'none'
        def send(self, f): pass
        def sleep_until_next_frame(self): time.sleep(1 / 30)
        def close(self): pass
    try:
        vcam = NoCam() if a.no_vcam else pyvirtualcam.Camera(width=W, height=H, fps=30, fmt=pyvirtualcam.PixelFormat.BGR)
        log(f'virtual camera: {vcam.device}')
    except Exception as e:
        log(f'virtual camera not available: {e}')
        if not a.no_preview:
            cv2.imshow(title, status_frame(1200, 260, f'Virtual camera not available:\n{e}\nIf OBS has its Virtual Camera on, stop it first.'))
            cv2.waitKey(10000)
        browser.kill()
        return 3

    t0 = time.monotonic()
    sent = 0
    out = None
    try:
        while True:
            f = latest['frame']
            waiting = f is None or time.monotonic() - latest['at'] > 3
            if waiting:
                msg = 'Loading...' if f is None else 'Camera page stopped sending.\nIs the webcam used by another app?'
                out = status_frame(W, H, msg)
            else:
                out = f if f.shape[1] == W and f.shape[0] == H else cv2.resize(f, (W, H))
                if mirror[0] or coaching[0]:
                    out = cv2.flip(out, 1)
            vcam.send(out)
            sent += 1
            if not a.no_preview:
                cv2.imshow(title, cv2.resize(out, (960, int(H * 960 / W))))
                k = cv2.waitKey(1) & 0xFF
                if k == 27 or cv2.getWindowProperty(title, cv2.WND_PROP_VISIBLE) < 1:
                    break
            vcam.sleep_until_next_frame()
            if a.seconds and time.monotonic() - t0 > a.seconds:
                break
            if browser.poll() is not None:
                log('browser exited; restarting it')
                browser = subprocess.Popen(browser.args, creationflags=CREATE_NO_WINDOW, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    finally:
        el = time.monotonic() - t0
        log(f'sent {sent} frames, page delivered {latest["n"]} ({latest["n"] / max(el, 1e-3):.1f} fps)')
        if a.save and out is not None:
            cv2.imwrite(a.save, out)
        vcam.close()
        browser.kill()
        cv2.destroyAllWindows()
        shutil.rmtree(profile, ignore_errors=True)
    return 0


if __name__ == '__main__':
    sys.exit(main())
