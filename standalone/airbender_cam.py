"""Airbender Arrow standalone camera - v1.6.0 - 2026-12-07

No OBS needed. Reads the webcam, tracks the face with MediaPipe Face Landmarker, paints the
blue airbender arrow and sends the result to a virtual camera that Zoom / Teams / Meet can
pick ("OBS Virtual Camera": the driver ships with OBS, but OBS itself does not run).
The look and position come live from the controller through the local server
(http://127.0.0.1:10877/api/events), the same settings the OBS version uses.

Usage:  pythonw airbender_cam.py [--cam c922] [--width 1920 --height 1080] [--no-preview] [--test-video file]
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import threading
import time
import urllib.request

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.join(HERE, '..', 'web', 'vendor', 'face_landmarker.task')
SERVER = 'http://127.0.0.1:10877'
LOG = os.path.join(HERE, 'airbender_cam.log')

# ---------------------------------------------------------------- settings (live from the server)
S = dict(lift=0.0, shift=0.0, tilt=0.0, width=1.0, head=1.0, headLength=1.0, tail=1.0,
         opacity=0.92, glow=1.0, smooth=1.0, color='#58b7ff', outline=True, mirror=False,
         bald=False, domeSize=1.0, baldFill=1.0, skinBrightness=0.0, skinWarmth=0.0, shine=0.5,
         arrow=True, skinPick=False, skinColor='#c8a090',
         anime=False, animeSize=1.1, animeLine=1.0, animeHair='spiky', hairColor='#3b2a26', eyeColor='#3f7fd8', eyeAuto=True)
snapshot_wanted = threading.Event()  # controller's skin-colour picker asked for a picture
settings_loaded = threading.Event()
settings_version = [0]


def log(msg: str) -> None:
    line = f'{time.strftime("%H:%M:%S")} {msg}'
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
    except OSError:
        pass
    if sys.stdout:
        try:
            print(line, flush=True)
        except Exception:
            pass


def apply_settings(d: dict) -> None:
    if d.get('smooth') != S.get('smooth'):
        filters.clear()
    S.update(d)
    settings_version[0] += 1
    settings_loaded.set()


def settings_thread() -> None:
    """Follow /api/events (Server-Sent Events); reconnect if the server restarts."""
    while True:
        try:
            with urllib.request.urlopen(f'{SERVER}/api/events?role=viewer', timeout=60) as r:
                event = None
                for raw in r:
                    line = raw.decode('utf-8').rstrip('\r\n')
                    if line.startswith('event:'):
                        event = line[6:].strip()
                    elif line.startswith('data:') and event == 'settings':
                        apply_settings(json.loads(line[5:]))
                    elif line.startswith('data:') and event == 'snapshot-request':
                        snapshot_wanted.set()
        except Exception as e:  # server down or restarted
            log(f'settings server: {e}; retrying')
            settings_loaded.set()  # fall back to defaults rather than hang
            time.sleep(3)


# ---------------------------------------------------------------- vector helpers
def norm(v):
    n = np.linalg.norm(v)
    return v / n if n else v


# ---------------------------------------------------------------- One Euro smoothing
class OneEuro:
    def __init__(self, min_cutoff: float, beta: float):
        self.min_cutoff, self.beta, self.x, self.dx, self.t = min_cutoff, beta, None, 0.0, 0.0

    @staticmethod
    def alpha(cutoff, dt):
        tau = 1 / (2 * math.pi * cutoff)
        return 1 / (1 + tau / dt)

    def __call__(self, v, t):
        if self.x is None:
            self.x, self.t = v, t
            return v
        dt = max(t - self.t, 1e-3)
        self.t = t
        dv = (v - self.x) / dt
        self.dx += self.alpha(1, dt) * (dv - self.dx)
        cutoff = self.min_cutoff + self.beta * abs(self.dx)
        self.x += self.alpha(cutoff, dt) * (v - self.x)
        return self.x


IDX = dict(top=10, midForehead=151, glabella=9, glabellaLow=8, noseBridge=168, left=234, right=454, chin=152)
filters: dict = {}


def smoothed(lms, W, H, t):
    sm = max(S['smooth'], 0.05)
    out = {}
    for k, i in IDX.items():
        p = lms[i]
        raw = (p[0] * W, p[1] * H, p[2] * W)
        if k not in filters:
            filters[k] = [OneEuro(1.2 / sm, 0.02 / sm) for _ in range(3)]
        out[k] = np.array([f(v, t) for f, v in zip(filters[k], raw)])
    return out


# ---------------------------------------------------------------- arrow geometry (same as web/arrow.js)
def build_arrow(P):
    w = np.linalg.norm(P['right'] - P['left'])
    if w < 20:
        return None
    r = norm(P['right'] - P['left'])
    up_raw = P['top'] - P['chin']
    u = norm(up_raw - r * np.dot(up_raw, r))
    f = norm(np.cross(r, u))
    if f[2] > 0:
        f = -f
    if S['tilt']:
        a = math.radians(S['tilt'])
        c, s = math.cos(a), math.sin(a)
        r, u = r * c + u * s, u * c - r * s

    hw = 0.11 * w * S['width']
    head_half = 0.36 * w * S['head']

    def side_curve(s):
        return f * (-(s * s) / (2 * 0.62 * w))

    R, phi0 = 0.75 * w, math.radians(30)
    C = P['top'] - (f * math.cos(phi0) + u * math.sin(phi0)) * R
    scalp = []
    deg = 30 + 170 * S['tail']
    while deg >= 30:
        th = math.radians(deg)
        n = f * math.cos(th) + u * math.sin(th)
        scalp.append((C + n * R, -n[2]))
        deg -= 4
    first = next((i for i, (_, facing) in enumerate(scalp) if facing > -0.05), len(scalp) - 1)
    spine = [p for p, _ in scalp[first:]]

    fh = P['top'] - P['glabella']
    tip = P['glabella'] + fh * (0.3 + S['lift'])
    base = tip + fh * (0.55 * S['headLength'])
    spine += [P['top'] + (P['midForehead'] - P['top']) * 0.5, P['midForehead']]
    base_along = np.dot(base - tip, u)
    shaft = [p for p in spine if np.dot(p - tip, u) > base_along + 0.01 * w or np.dot(p - tip, f) < -0.05 * w]
    shaft.append(base)

    left = [p - r * hw + side_curve(hw) for p in shaft]
    right = [p + r * hw + side_curve(hw) for p in shaft]
    corner_l = base - r * head_half + side_curve(head_half)
    corner_r = base + r * head_half + side_curve(head_half)
    shift = r * (S['shift'] * w)
    xy = lambda p: [(p + shift)[0], (p + shift)[1]]
    # convex pieces (shaft segments + arrowhead): filled one by one, so the shape is always solid
    # even where the tail folds back over itself (OpenCV fills self-overlapping outlines with holes)
    pieces = [np.array([xy(left[i]), xy(left[i + 1]), xy(right[i + 1]), xy(right[i])]) for i in range(len(left) - 1)]
    pieces.append(np.array([xy(corner_l), xy(tip), xy(corner_r)]))
    return pieces, w


def hex_to_bgr(h: str):
    h = h.lstrip('#')
    return int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16)


def draw_arrow(frame, pieces, w):
    """Blend the arrow into the frame, working only on the box around it (fast at 1080p)."""
    H, W = frame.shape[:2]
    k = int(0.05 * w * S['glow']) * 2 + 1 if S['glow'] > 0 else 1
    pad = k + 4
    allp = np.vstack(pieces)
    x0, y0 = np.floor(allp.min(0)).astype(int) - pad
    x1, y1 = np.ceil(allp.max(0)).astype(int) + pad
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    if x1 <= x0 or y1 <= y0:
        return
    roi = frame[y0:y1, x0:x1]
    mask = np.zeros(roi.shape[:2], np.uint8)
    for pc in pieces:  # union of convex pieces = solid arrow
        cv2.fillConvexPoly(mask, np.round((pc - [x0, y0]) * 16).astype(np.int32), 255, cv2.LINE_AA, 4)
    color = hex_to_bgr(S['color'])
    a = mask.astype(np.float32) / 255 * S['opacity']
    if S['glow'] > 0:  # soft halo around the arrow
        halo = cv2.GaussianBlur(mask, (k, k), 0).astype(np.float32) / 255 * 0.6 * min(S['glow'], 2) / 2
        a = np.maximum(a, halo * S['opacity'])
    a = a[..., None]
    roi[:] = (roi * (1 - a) + np.array(color, np.float32) * a).astype(np.uint8)
    if S['outline']:  # one clean outline around the whole shape
        contours, _ = cv2.findContours((mask > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        edge = roi.copy()
        cv2.drawContours(edge, contours, -1, (168, 95, 29), max(1, int(0.006 * w)), cv2.LINE_AA)
        o = min(1, S['opacity'] * 0.6)
        cv2.addWeighted(edge, o, roi, 1 - o, 0, roi)

# ---------------------------------------------------------------- zoomed face detection
class PersonMask(threading.Thread):
    """Where the people are, refreshed about once a second in the background (DeepLab, 'person'
    class). A face only counts if it sits on a person, so writing on a whiteboard that the face
    model mistakes for a face is ignored. Works for people far from the camera too."""

    def __init__(self):
        super().__init__(daemon=True)
        import mediapipe as mp
        from mediapipe.tasks import python as mpt
        from mediapipe.tasks.python import vision
        self.mp = mp
        model = os.path.abspath(os.path.join(HERE, '..', 'web', 'vendor', 'deeplab_v3.tflite'))
        self.seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=mpt.BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.IMAGE,
            output_category_mask=True, output_confidence_masks=False))
        self.frame = None
        self.mask = None  # bool array, small
        self.wake = threading.Event()
        self.start()

    def feed(self, frame_bgr):
        self.frame = cv2.resize(frame_bgr, (640, 360), interpolation=cv2.INTER_AREA)
        self.wake.set()

    def run(self):
        while True:
            self.wake.wait()
            self.wake.clear()
            f = self.frame
            try:
                r = self.seg.segment(self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)))
                m = r.category_mask.numpy_view()
                self.mask = cv2.dilate((m.reshape(m.shape[:2]) == 15).astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
            except Exception as e:  # never stop the camera over this
                log(f'person mask: {e}')
            time.sleep(1.0)

    def on_person(self, lms):
        m = self.mask
        if m is None:
            return True  # not known yet
        mh, mw = m.shape
        pts = [m[min(mh - 1, max(0, int(lms[i][1] * mh))), min(mw - 1, max(0, int(lms[i][0] * mw)))] for i in (1, 151, 50, 280, 152)]
        return sum(pts) >= 3

class ZoomedDetector:
    """Searches zoomed crops so a face across the room is found, then follows it."""

    def __init__(self, landmarker):
        self.lm, self.roi, self.misses, self.step, self.hits = landmarker, None, 0, 0, 0
        self.person = PersonMask()
        self.person_n = 0

    def search_rois(self, W, H):
        out = [None]
        for frac in (0.6, 0.4):
            s = round(H * frac)
            nx, ny = math.ceil(W / (s * 0.75)), math.ceil(H / (s * 0.75))
            for j in range(ny):
                for i in range(nx):
                    out.append((round((W - s) * (i / (nx - 1) if nx > 1 else 0.5)), round((H - s) * (j / (ny - 1) if ny > 1 else 0.5)), s))
        return out

    def detect(self, frame_bgr, ts_ms):
        import mediapipe as mp
        H, W = frame_bgr.shape[:2]
        r = self.roi
        if r is None:
            rois = self.search_rois(W, H)
            r = rois[self.step % len(rois)]
            self.step += 1
        img = frame_bgr if r is None else cv2.resize(frame_bgr[r[1]:r[1] + r[2], r[0]:r[0] + r[2]], (640, 640))
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
        res = self.lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(img)), ts_ms)
        if not res.face_landmarks:
            if self.roi is None:
                self.hits = 0
            else:
                self.misses += 1
                if self.misses > 8:
                    self.roi, self.step, self.hits = None, 0, 0
            return None
        self.misses = 0
        raw = res.face_landmarks[0]
        if r is None:
            lms = [(p.x, p.y, p.z) for p in raw]
        else:
            x, y, s = r
            lms = [((x + p.x * s) / W, (y + p.y * s) / H, p.z * s / W) for p in raw]
        xs = [p[0] * W for p in lms]
        ys = [p[1] * H for p in lms]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        s = min(H, max(256, max(x1 - x0, y1 - y0) * 2.4))
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2 - (y1 - y0) * 0.15
        s = int(round(s))
        self.roi = (int(round(min(max(cx - s / 2, 0), W - s))), int(round(min(max(cy - s / 2, 0), H - s))), s)
        self.person_n += 1
        if self.person_n % 30 == 1:
            self.person.feed(frame_bgr)
        if not self.person.on_person(lms):
            self.hits, self.roi = 0, None
            return None
        self.hits += 1
        # a real face is found again in the follow-up crop; one-off hits (e.g. writing on a board) are not
        return lms if self.hits >= 2 else None


# ---------------------------------------------------------------- camera
def list_cameras():
    try:
        from pygrabber.dshow_graph import FilterGraph
        return FilterGraph().get_input_devices()
    except Exception:
        return []


def open_camera(want: str, w: int, h: int):
    names = list_cameras()
    idx = 0
    if names:
        match = [i for i, n in enumerate(names) if want and want.lower() in n.lower()]
        real = [i for i, n in enumerate(names) if not any(x in n.lower() for x in ('virtual', 'obs', 'unity'))]
        idx = (match or real or [0])[0]
        log(f'cameras: {names}; using {idx}: {names[idx]}')
    cap = cv2.VideoCapture(idx, cv2.CAP_DSHOW)
    cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*'MJPG'))
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, w)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, h)
    cap.set(cv2.CAP_PROP_FPS, 30)
    return cap


def make_landmarker():
    import mediapipe as mp
    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision
    opts = vision.FaceLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=os.path.abspath(MODEL)),
        running_mode=vision.RunningMode.VIDEO, num_faces=1,
        min_face_detection_confidence=0.6, min_face_presence_confidence=0.6, min_tracking_confidence=0.5)
    return vision.FaceLandmarker.create_from_options(opts)


def status_frame(w, h, text):
    img = np.zeros((h, w, 3), np.uint8)
    for i, line in enumerate(text.split('\n')):
        cv2.putText(img, line, (40, 80 + i * 50), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 255), 2, cv2.LINE_AA)
    return img


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--cam', default='c922', help='part of the camera name')
    ap.add_argument('--width', type=int, default=1280)
    ap.add_argument('--height', type=int, default=720)
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--no-vcam', action='store_true', help='preview only (testing)')
    ap.add_argument('--test-video', help='use a video file instead of the webcam')
    ap.add_argument('--window', help='use a window instead of the webcam: part of its title, e.g. "Zoom Meeting"')
    ap.add_argument('--crop', default='0.06,0,0.10,0',
                    help='with --window: top,right,bottom,left to cut off, as fractions (Zoom title bar + toolbar)')
    ap.add_argument('--frames', type=int, default=0, help='stop after N frames (testing)')
    ap.add_argument('--save', help='save the last frame as PNG (testing)')
    a = ap.parse_args()

    threading.Thread(target=settings_thread, daemon=True).start()
    title = 'Airbender Arrow - in Zoom/Teams pick "OBS Virtual Camera" - Esc to quit'

    if a.window:
        from window_capture import WindowCapture
        cap = WindowCapture(a.window, a.width, a.height, tuple(float(x) for x in a.crop.split(',')), log=log)
    elif a.test_video:
        cap = cv2.VideoCapture(a.test_video)
    else:
        cap = open_camera(a.cam, a.width, a.height)
    ok, frame = cap.read()
    if not ok:
        msg = 'Camera busy or missing.\nClose OBS / Zoom preview using the webcam, then start again.'
        log(msg.replace('\n', ' '))
        if not a.no_preview:
            cv2.imshow(title, status_frame(960, 300, msg))
            cv2.waitKey(8000)
        return 2
    H, W = frame.shape[:2]
    log(f'camera {W}x{H}')

    landmarker = make_landmarker()
    det = ZoomedDetector(landmarker)
    settings_loaded.wait(5)

    vcam = None
    if not a.no_vcam:
        import pyvirtualcam
        try:
            vcam = pyvirtualcam.Camera(width=W, height=H, fps=30, fmt=pyvirtualcam.PixelFormat.BGR)
            log(f'virtual camera: {vcam.device} ({vcam.backend})')
        except Exception as e:
            msg = f'Virtual camera not available:\n{e}\nIf OBS has its Virtual Camera on, stop it first.'
            log(msg.replace('\n', ' '))
            if not a.no_preview:
                cv2.imshow(title, status_frame(1400, 300, msg))
                cv2.waitKey(10000)
            return 3

    t0 = time.monotonic()
    last_face, n, faces = 0.0, 0, 0
    bald = None
    anime = None
    last_ts = -1
    while True:
        if n:
            ok, frame = cap.read()
            if not ok:
                if a.test_video:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                log('camera stopped')
                break
        t = time.monotonic() - t0
        ts = max(int(t * 1000), last_ts + 1)
        last_ts = ts
        if snapshot_wanted.is_set():  # plain camera frame for the controller's skin picker
            snapshot_wanted.clear()
            ok_j, jpg = cv2.imencode('.jpg', cv2.flip(frame, 1) if S['mirror'] else frame, [cv2.IMWRITE_JPEG_QUALITY, 90])
            if ok_j:
                threading.Thread(target=lambda b=jpg.tobytes(): urllib.request.urlopen(urllib.request.Request(f'{SERVER}/api/snapshot', data=b, method='POST'), timeout=5), daemon=True).start()
        if n % 30 == 0:
            det.person.feed(frame)  # keep the person map fresh even while no face is found
        lms = det.detect(frame, ts)
        if lms:
            if t - last_face > 0.5:
                filters.clear()
                if bald:
                    bald.reset()
                if anime:
                    anime.reset()
            last_face = t
            faces += 1
            if S['anime']:  # anime head replaces the whole head
                if anime is None:
                    from anime import Anime
                    anime = Anime()
                h = S['skinColor']
                anime.draw(frame, lms, S, (int(h[5:7], 16), int(h[3:5], 16), int(h[1:3], 16)) if S['skinPick'] else None)
            elif S['bald']:
                if bald is None:
                    from bald import Bald
                    bald = Bald()
                bald.draw(frame, lms, S, ts)
            arrow = build_arrow(smoothed(lms, W, H, t))
            if arrow is not None and S['arrow'] and not S['anime']:
                draw_arrow(frame, *arrow)
        out = cv2.flip(frame, 1) if S['mirror'] else frame
        if vcam:
            vcam.send(out)
        if not a.no_preview:
            pw = 960
            cv2.imshow(title, cv2.resize(out, (pw, int(H * pw / W))))
            k = cv2.waitKey(1) & 0xFF
            if k == 27 or cv2.getWindowProperty(title, cv2.WND_PROP_VISIBLE) < 1:
                break
        elif vcam:
            vcam.sleep_until_next_frame()
        n += 1
        if a.frames and n >= a.frames:
            break
    log(f'frames {n}, face found on {faces}, {n / max(time.monotonic() - t0, 1e-3):.1f} fps')
    if a.save:
        cv2.imwrite(a.save, out)
    cap.release()
    if vcam:
        vcam.close()
    cv2.destroyAllWindows()
    return 0


if __name__ == '__main__':
    sys.exit(main())
