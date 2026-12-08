"""Window capture source for airbender_cam.py - v1.0.0 - 2026-12-07

Grabs a window (e.g. the Zoom meeting with someone pinned) as if it were a camera.
Uses PrintWindow(PW_RENDERFULLCONTENT), so the window may sit behind other windows,
but it must not be minimized. Output is always out_w x out_h (scaled to fill, edges cut), because the
virtual camera needs a fixed size even when the window is resized.
Pure ctypes: no extra packages.
"""
from __future__ import annotations

import ctypes
import time
from ctypes import wintypes

import cv2
import numpy as np

user32 = ctypes.WinDLL('user32', use_last_error=True)
gdi32 = ctypes.WinDLL('gdi32', use_last_error=True)
try:  # real pixels, not scaled ones, on high-DPI screens
    ctypes.WinDLL('shcore').SetProcessDpiAwareness(2)
except Exception:
    try:
        user32.SetProcessDPIAware()
    except Exception:
        pass

PW_CLIENTONLY, PW_RENDERFULLCONTENT = 1, 2
EnumProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.PrintWindow.argtypes = [wintypes.HWND, wintypes.HDC, wintypes.UINT]
user32.GetDC.restype = wintypes.HDC
user32.GetDC.argtypes = [wintypes.HWND]
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateCompatibleBitmap.restype = wintypes.HBITMAP
gdi32.CreateCompatibleBitmap.argtypes = [wintypes.HDC, ctypes.c_int, ctypes.c_int]
gdi32.SelectObject.restype = wintypes.HGDIOBJ
gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteDC.argtypes = [wintypes.HDC]
gdi32.GetDIBits.argtypes = [wintypes.HDC, wintypes.HBITMAP, wintypes.UINT, wintypes.UINT,
                            ctypes.c_void_p, ctypes.c_void_p, wintypes.UINT]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [('biSize', wintypes.DWORD), ('biWidth', wintypes.LONG), ('biHeight', wintypes.LONG),
                ('biPlanes', wintypes.WORD), ('biBitCount', wintypes.WORD), ('biCompression', wintypes.DWORD),
                ('biSizeImage', wintypes.DWORD), ('biXPelsPerMeter', wintypes.LONG),
                ('biYPelsPerMeter', wintypes.LONG), ('biClrUsed', wintypes.DWORD), ('biClrImportant', wintypes.DWORD)]


def window_title(hwnd) -> str:
    n = user32.GetWindowTextLengthW(hwnd)
    buf = ctypes.create_unicode_buffer(n + 1)
    user32.GetWindowTextW(hwnd, buf, n + 1)
    return buf.value


def list_windows():
    out = []

    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd):
            t = window_title(hwnd)
            if t:
                out.append((hwnd, t))
        return True
    user32.EnumWindows(EnumProc(cb), 0)
    return out


def find_window(want: str):
    """First visible window whose title contains `want` (never our own preview window)."""
    w = want.lower()
    hits = [(h, t) for h, t in list_windows() if w in t.lower() and not t.startswith('Airbender Arrow')]
    # an exact title beats a partial one ("Zoom Meeting" over "Zoom Workplace - Zoom Meeting notes")
    hits.sort(key=lambda ht: (ht[1].lower() != w, len(ht[1])))
    return hits[0] if hits else (None, None)


def grab(hwnd):
    """BGR image of the window's client area, or None."""
    r = wintypes.RECT()
    if not user32.GetClientRect(hwnd, ctypes.byref(r)):
        return None
    w, h = r.right - r.left, r.bottom - r.top
    if w < 16 or h < 16:
        return None
    hdc = user32.GetDC(hwnd)
    mdc = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, h)
    old = gdi32.SelectObject(mdc, bmp)
    try:
        if not user32.PrintWindow(hwnd, mdc, PW_CLIENTONLY | PW_RENDERFULLCONTENT):
            return None
        bi = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)
        buf = np.empty((h, w, 4), np.uint8)
        if not gdi32.GetDIBits(mdc, bmp, 0, h, buf.ctypes.data, ctypes.byref(bi), 0):
            return None
        return np.ascontiguousarray(buf[:, :, :3])
    finally:
        gdi32.SelectObject(mdc, old)
        gdi32.DeleteObject(bmp)
        gdi32.DeleteDC(mdc)
        user32.ReleaseDC(hwnd, hdc)


def trim_dark(img, thresh=40, min_frac=0.25):
    """Cut the dark bars Zoom puts around a pinned video (rows/cols that are nearly all dark)."""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    lit = g > thresh
    rows = np.where(lit.mean(axis=1) > 0.15)[0]
    cols = np.where(lit.mean(axis=0) > 0.15)[0]
    if len(rows) == 0 or len(cols) == 0:
        return img
    y0, y1, x0, x1 = rows[0], rows[-1] + 1, cols[0], cols[-1] + 1
    H, W = img.shape[:2]
    if (y1 - y0) < H * min_frac or (x1 - x0) < W * min_frac:
        return img  # mostly dark picture: keep it whole rather than zoom into a speck
    return img[y0:y1, x0:x1]


def cover(img, W, H):
    """Scale to fill W x H and cut the overflow. Black bars make the face model miss faces, so no bars."""
    h, w = img.shape[:2]
    s = max(W / w, H / h)
    nw, nh = max(W, round(w * s)), max(H, round(h * s))
    big = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    x, y = (nw - W) // 2, (nh - H) // 2
    return big[y:y + H, x:x + W]


def letterbox(img, W, H):
    h, w = img.shape[:2]
    s = min(W / w, H / h)
    nw, nh = max(1, int(w * s)), max(1, int(h * s))
    out = np.zeros((H, W, 3), np.uint8)
    x, y = (W - nw) // 2, (H - nh) // 2
    out[y:y + nh, x:x + nw] = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR)
    return out


class WindowCapture:
    """cv2.VideoCapture look-alike: read() -> (ok, frame)."""

    def __init__(self, want: str, out_w: int, out_h: int, crop=(0.06, 0.0, 0.10, 0.0), fps=30, log=print):
        self.want, self.W, self.H = want, out_w, out_h
        self.crop = crop  # top, right, bottom, left as fractions: Zoom's title bar and toolbar
        self.period = 1.0 / fps
        self.log = log
        self.hwnd, self.title = None, None
        self.last = None
        self.next_t = 0.0
        self.lost_since = None

    def _find(self):
        self.hwnd, self.title = find_window(self.want)
        if self.hwnd:
            self.log(f'window: "{self.title}"')
        return self.hwnd

    def read(self):
        now = time.monotonic()
        if now < self.next_t:
            time.sleep(self.next_t - now)
        self.next_t = max(now, self.next_t) + self.period
        if not self.hwnd or not user32.IsWindow(self.hwnd):
            if not self._find():
                return self._hold('window "%s" not found' % self.want)
        if user32.IsIconic(self.hwnd):
            return self._hold('window is minimized')
        img = grab(self.hwnd)
        if img is None:
            self.hwnd = None
            return self._hold('grab failed')
        h, w = img.shape[:2]
        t, r, b, l = self.crop
        img = img[int(h * t):h - int(h * b), int(w * l):w - int(w * r)]
        if img.size == 0:
            return self._hold('crop left nothing')
        self.last = cover(trim_dark(img), self.W, self.H)
        self.lost_since = None
        return True, self.last.copy()

    def _hold(self, why):
        """Keep the camera alive with the last good frame (or a note) so Zoom never drops it."""
        if self.lost_since is None:
            self.lost_since = time.monotonic()
            self.log(why)
        if self.last is not None:
            return True, self.last.copy()
        img = np.zeros((self.H, self.W, 3), np.uint8)
        cv2.putText(img, f'Waiting for window "{self.want}"', (40, self.H // 2), cv2.FONT_HERSHEY_SIMPLEX,
                    1.1, (255, 255, 255), 2, cv2.LINE_AA)
        return True, img

    def set(self, *_):
        return False

    def release(self):
        pass
