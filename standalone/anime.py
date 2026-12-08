"""Airbender Arrow - anime head for the standalone camera - v1.6.0 - 2026-12-07
Same character and face tracking as web/anime.js, drawn with OpenCV.
Head units: 1 = face width, origin between the eyes, x right, y down.
"""
from __future__ import annotations

import colorsys
import math

import cv2
import numpy as np

EYE_L = dict(top=159, bottom=145, inner=133, outer=33, iris=468)
EYE_R = dict(top=386, bottom=374, inner=362, outer=263, iris=473)
INK = (34, 30, 42)  # BGR


def clamp(v, a, b):
    return max(a, min(b, v))


def ema(prev, v, k):
    return v if prev is None else prev + k * (v - prev)


def hex_bgr(h):
    return (int(h[5:7], 16), int(h[3:5], 16), int(h[1:3], 16))


def hls_bgr(h, l, s):
    r, g, b = colorsys.hls_to_rgb(h / 360, l, s)
    return (int(b * 255), int(g * 255), int(r * 255))


def scale_col(c, k):
    return tuple(int(clamp(v * k, 0, 255)) for v in c)


def mix(c, d, k):
    return tuple(int(a + (b - a) * k) for a, b in zip(c, d))


def bez(p0, p1, p2, p3, n=18):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = map(np.array, (p0, p1, p2, p3))
    return ((1 - t) ** 3) * p0 + 3 * ((1 - t) ** 2) * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3


def quad(p0, p1, p2, n=14):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2 = map(np.array, (p0, p1, p2))
    return ((1 - t) ** 2) * p0 + 2 * (1 - t) * t * p1 + t * t * p2


def ell(cx, cy, rx, ry, rot=0.0, n=36):
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    x, y = rx * np.cos(a), ry * np.sin(a)
    c, s = math.cos(rot), math.sin(rot)
    return np.stack([cx + x * c - y * s, cy + x * s + y * c], 1)


class Anime:
    def __init__(self):
        self.st = {}
        self.eye_sample = None
        self.skin_sample = None
        self.n = 0

    def reset(self):
        self.st = {}

    # ------------------------------------------------------------ measurements
    def measure(self, lms, W, H):
        p = lambda i: np.array([lms[i][0] * W, lms[i][1] * H, lms[i][2] * W])
        d2 = lambda a, b: float(np.hypot(*(a[:2] - b[:2])))
        L, R, mid, nose, chin, top = p(234), p(454), p(168), p(1), p(152), p(10)
        w = float(np.linalg.norm(R - L))
        roll = math.atan2(R[1] - L[1], R[0] - L[0])
        cr, sr = math.cos(-roll), math.sin(-roll)
        rot = lambda q: np.array([(q[0] - mid[0]) * cr - (q[1] - mid[1]) * sr, (q[0] - mid[0]) * sr + (q[1] - mid[1]) * cr])
        nl, ll, rl, cl, tl = rot(nose), rot(L), rot(R), rot(chin), rot(top)
        yaw = clamp((nl[0] - ll[0]) / max(rl[0] - ll[0], 1) * 2 - 1, -1, 1)
        pitch = clamp((nl[1] / max(cl[1] - tl[1], 1) - 0.18) * 4, -1, 1)

        def eye(e):
            width = d2(p(e['inner']), p(e['outer']))
            opn = clamp((d2(p(e['top']), p(e['bottom'])) / max(width, 1) - 0.1) / 0.2, 0, 1)
            a, b, ir, t, bo = rot(p(e['inner'])), rot(p(e['outer'])), rot(p(e['iris'])), rot(p(e['top'])), rot(p(e['bottom']))
            gx = clamp((ir[0] - min(a[0], b[0])) / max(abs(b[0] - a[0]), 1) * 2 - 1, -1, 1)
            gy = clamp((ir[1] - t[1]) / max(bo[1] - t[1], 1) * 2 - 1, -1, 1)
            return opn, gx, gy

        oL, gxl, gyl = eye(EYE_L)
        oR, gxr, gyr = eye(EYE_R)
        mw = d2(p(61), p(291))
        mouth = clamp((d2(p(13), p(14)) / w - 0.01) / 0.18, 0, 1)
        wide = clamp((mw / w - 0.33) / 0.15, 0, 1)
        ml, mr, mt = rot(p(61)), rot(p(291)), rot(p(13))
        smile = clamp((mt[1] - (ml[1] + mr[1]) / 2) / w * 12, -1, 1)
        brow = clamp((((rot(p(159))[1] - rot(p(105))[1]) + (rot(p(386))[1] - rot(p(334))[1])) / 2 / w - 0.08) / 0.06, 0, 1)

        s, g = self.st, self.st.get
        s['x'], s['y'] = ema(g('x'), mid[0], 0.5), ema(g('y'), mid[1], 0.5)
        s['w'] = ema(g('w'), w, 0.3)
        s['roll'], s['yaw'], s['pitch'] = ema(g('roll'), roll, 0.5), ema(g('yaw'), yaw, 0.5), ema(g('pitch'), pitch, 0.4)
        s['openL'], s['openR'] = ema(g('openL'), oL, 0.7), ema(g('openR'), oR, 0.7)
        s['gx'], s['gy'] = ema(g('gx'), (gxl + gxr) / 2, 0.5), ema(g('gy'), (gyl + gyr) / 2, 0.5)
        s['mouth'], s['wide'], s['smile'] = ema(g('mouth'), mouth, 0.6), ema(g('wide'), wide, 0.5), ema(g('smile'), smile, 0.4)
        s['brow'] = ema(g('brow'), brow, 0.5)
        return s

    def sample(self, frame, lms, W, H):
        self.n += 1
        if self.n % 15 != 1:
            return
        w = self.st.get('w', 100)

        def avg(i, r):
            x, y, r = int(lms[i][0] * W), int(lms[i][1] * H), max(1, int(r))
            patch = frame[max(0, y - r):y + r, max(0, x - r):x + r]
            return patch.reshape(-1, 3).mean(0) if patch.size else None

        eyes = [c for c in (avg(468, w * 0.012), avg(473, w * 0.012)) if c is not None]
        if eyes:
            c = np.mean(eyes, 0)
            self.eye_sample = c if self.eye_sample is None else self.eye_sample + 0.3 * (c - self.eye_sample)
        f = avg(151, w * 0.03)
        if f is not None:
            self.skin_sample = f if self.skin_sample is None else self.skin_sample + 0.3 * (f - self.skin_sample)

    # ------------------------------------------------------------ drawing
    def draw(self, full, lms, S, skin_bgr=None):
        H, W = full.shape[:2]
        s = self.measure(lms, W, H)
        self.sample(full, lms, W, H)
        u = s['w'] * S['animeSize']
        # draw only inside the box around the head (all the layer copies stay small)
        x0, y0 = max(0, int(s['x'] - 1.2 * u)), max(0, int(s['y'] - 1.4 * u))
        x1, y1 = min(W, int(s['x'] + 1.2 * u)), min(H, int(s['y'] + 1.3 * u))
        if x1 <= x0 or y1 <= y0:
            return
        frame = full[y0:y1, x0:x1]
        lw = max(1, int(round(u * 0.012 * S['animeLine'])))
        yaw, ay = s['yaw'], abs(s['yaw'])
        cr, sr = math.cos(s['roll']), math.sin(s['roll'])
        ox, oy = s['x'] - x0, s['y'] - y0

        def T(pts):  # head units -> pixels (x16 for sub-pixel drawing)
            pts = np.asarray(pts, np.float64).reshape(-1, 2)
            x, y = pts[:, 0] * u, pts[:, 1] * u
            return np.round(np.stack([ox + x * cr - y * sr, oy + x * sr + y * cr], 1) * 16).astype(np.int32)

        fx = lambda x, d=1.0: x * (1 - 0.22 * ay) + yaw * 0.16 * d
        fy = lambda y: y + s['pitch'] * 0.07

        def fill(pts, col, outline=True, width=lw):
            q = T(pts)
            cv2.fillPoly(frame, [q], col, cv2.LINE_AA, 4)
            if outline:
                cv2.polylines(frame, [q], True, INK, width, cv2.LINE_AA, 4)

        def line(pts, col=INK, width=lw, closed=False):
            cv2.polylines(frame, [T(pts)], closed, col, max(1, int(width)), cv2.LINE_AA, 4)

        # colours
        if skin_bgr is not None:
            base = tuple(int(v) for v in skin_bgr)
        else:
            sk = self.skin_sample if self.skin_sample is not None else np.array([180, 200, 235])
            l = (sk.max() + sk.min()) / 510
            base = hls_bgr(24, clamp(l + 0.12, 0.55, 0.88), 0.62)
        skin = scale_col(base, 1.04)
        if S.get('eyeAuto') and self.eye_sample is not None:
            b, g, r = self.eye_sample / 255
            h, _, _ = colorsys.rgb_to_hls(r, g, b)
            hue = h * 360
            eye_col = hls_bgr(32, 0.38, 0.6) if hue < 50 or hue > 330 else hls_bgr(hue, 0.45, 0.7)
        else:
            eye_col = hex_bgr(S['eyeColor'])
        hair = hex_bgr(S['hairColor'])
        style = S.get('animeHair', 'spiky')

        # back hair
        if style == 'spiky':
            pts = [[-0.66, 0.2], [-0.78, -0.2], [-0.72, -0.55], [-0.55, -0.85], [-0.25, -1.05], [0.05, -1.08], [0.35, -1.0], [0.6, -0.8], [0.76, -0.5], [0.8, -0.15], [0.68, 0.2]]
            fill([[fx(x, -0.3), fy(y)] for x, y in pts], hair)
        elif style == 'short':
            fill(ell(fx(0, -0.3), fy(-0.28), 0.68, 0.72), hair)

        # ears
        for side in (-1, 1):
            if side * yaw > 0.55:
                continue
            fill(ell(fx(side * 0.53, -0.5), fy(0.12), 0.08, 0.14, side * 0.2), skin)

        # face
        f = lambda x, y: [fx(x, 0.2), fy(y)]
        face = np.vstack([
            bez(f(-0.5, -0.05), f(-0.56, -0.7), f(-0.28, -0.86), f(0, -0.86)),
            bez(f(0, -0.86), f(0.28, -0.86), f(0.56, -0.7), f(0.5, -0.05)),
            bez(f(0.5, -0.05), f(0.52, 0.5), f(0.24, 0.86), f(0, 0.94)),
            bez(f(0, 0.94), f(-0.24, 0.86), f(-0.52, 0.5), f(-0.5, -0.05)),
        ])
        fill(face, skin)

        # blush
        blush = frame.copy()
        for side in (-1, 1):
            cv2.fillPoly(blush, [T(ell(fx(side * 0.3), fy(0.33), 0.09, 0.045))], (130, 110, 255), cv2.LINE_AA, 4)
        cv2.addWeighted(blush, 0.28, frame, 0.72, 0, frame)

        # eyes
        for side in (-1, 1):
            opn = s['openL'] if side < 0 else s['openR']
            far = 1 - 0.35 * ay if side * yaw < 0 else 1
            self.eye(frame, T, fx(side * 0.21), fy(0.03), side, opn, far, eye_col, lw, s)

        # brows
        bc = INK if S['hairColor'].lower() == '#ffffff' else scale_col(hair, 0.6)
        for side in (-1, 1):
            y = fy(-0.2 - s['brow'] * 0.06)
            line(quad([fx(side * 0.1), y + 0.015], [fx(side * 0.22), y - 0.035], [fx(side * 0.33), y]), bc, lw * 1.6)

        # nose
        line([[fx(0.01, 1.3), fy(0.32)], [fx(-0.015, 1.3), fy(0.38)]], mix(INK, skin, 0.4), lw)

        # mouth
        self.mouth(frame, T, fx(0, 1.2), fy(0.6), s, lw)

        # front hair / bald arrow
        if style == 'spiky':
            bang = [[-0.56, -0.05], [-0.5, -0.45], [-0.42, -0.2], [-0.3, -0.5], [-0.2, -0.22], [-0.08, -0.52], [0.04, -0.24], [0.15, -0.55], [0.24, -0.25], [0.36, -0.52], [0.44, -0.2], [0.52, -0.42], [0.56, -0.05],
                    [0.6, -0.6], [0.3, -0.92], [-0.1, -0.95], [-0.45, -0.8], [-0.62, -0.5]]
            fill([[fx(x, 0.6), fy(y)] for x, y in bang], hair)
        elif style == 'short':
            f6 = lambda x, y: [fx(x, 0.6), fy(y)]
            fill(np.vstack([bez(f6(-0.52, -0.1), f6(-0.6, -0.8), f6(0.6, -0.8), f6(0.52, -0.1)),
                            quad(f6(0.52, -0.1), f6(0.3, -0.45), f6(-0.05, -0.38)),
                            quad(f6(-0.05, -0.38), f6(-0.35, -0.35), f6(-0.52, -0.1))]), hair)
        elif S.get('arrow', True):
            hw, hh = 0.06 * S['width'], 0.17 * S['head']
            tip_y = -0.18 - S['lift'] * 0.15
            base_y = tip_y - 0.16 * S['headLength']
            a = lambda x, y: [fx(x, 0.4), fy(y)]
            pts = [a(-hw, -0.86), a(-hw, base_y), a(-hh, base_y), a(0, tip_y), a(hh, base_y), a(hw, base_y), a(hw, -0.86)]
            layer = frame.copy()
            cv2.fillPoly(layer, [T(pts)], hex_bgr(S['color']), cv2.LINE_AA, 4)
            cv2.addWeighted(layer, S['opacity'], frame, 1 - S['opacity'], 0, frame)
            if S.get('outline', True):
                cv2.polylines(frame, [T(pts)], True, INK, lw, cv2.LINE_AA, 4)

    def eye(self, frame, T, cx, cy, side, opn, far, col, lw, s):
        ew, eh = 0.12 * far, 0.13
        P = lambda x, y: [cx + x, cy + y]
        if opn < 0.2:
            cv2.polylines(frame, [T(quad(P(-ew, 0), P(0, eh * 0.35), P(ew, 0)))], False, INK, lw * 2, cv2.LINE_AA, 4)
            return
        h = eh * (0.35 + 0.65 * opn)
        upper = bez(P(-ew, h * 0.1), P(-ew, -h * 1.05), P(ew, -h * 1.15), P(ew, -h * 0.05 * side))
        lower = bez(P(ew, -h * 0.05 * side), P(ew, h * 0.95), P(-ew, h * 0.95), P(-ew, h * 0.1))
        shape = np.vstack([upper, lower])
        # iris inside a mask of the eye shape
        mask = np.zeros(frame.shape[:2], np.uint8)
        cv2.fillPoly(mask, [T(shape)], 255, cv2.LINE_AA, 4)
        layer = frame.copy()
        cv2.fillPoly(layer, [T(shape)], (255, 255, 255), cv2.LINE_AA, 4)
        ix, iy, ir = s['gx'] * ew * 0.45, s['gy'] * h * 0.25 + h * 0.08, 0.085
        cv2.fillPoly(layer, [T(ell(cx + ix, cy + iy, ir * 0.85 * far, ir))], col, cv2.LINE_AA, 4)
        cv2.fillPoly(layer, [T(ell(cx + ix, cy + iy - ir * 0.45, ir * 0.85 * far, ir * 0.5))], scale_col(col, 0.6), cv2.LINE_AA, 4)
        cv2.fillPoly(layer, [T(ell(cx + ix, cy + iy + ir * 0.05, ir * 0.38 * far, ir * 0.5))], (16, 12, 20), cv2.LINE_AA, 4)
        cv2.fillPoly(layer, [T(ell(cx + ix - ir * 0.35, cy + iy - ir * 0.4, ir * 0.3, ir * 0.36))], (255, 255, 255), cv2.LINE_AA, 4)
        cv2.fillPoly(layer, [T(ell(cx + ix + ir * 0.35, cy + iy + ir * 0.45, ir * 0.12, ir * 0.12))], (255, 255, 255), cv2.LINE_AA, 4)
        m = (mask.astype(np.float32) / 255)[..., None]
        frame[:] = (frame * (1 - m) + layer * m).astype(np.uint8)
        cv2.polylines(frame, [T(upper)], False, INK, lw * 3, cv2.LINE_AA, 4)
        oxx = ew if side > 0 else -ew
        cv2.polylines(frame, [T([P(oxx, -h * 0.1), P(oxx + side * 0.04, -h * 0.35)])], False, INK, lw * 2, cv2.LINE_AA, 4)
        cv2.polylines(frame, [T(quad(P(-ew * 0.7, h * 0.82), P(0, h * 0.98), P(ew * 0.7, h * 0.82)))], False, INK, max(1, lw), cv2.LINE_AA, 4)

    def mouth(self, frame, T, cx, cy, s, lw):
        mw = 0.07 + s['wide'] * 0.08
        P = lambda x, y: [cx + x, cy + y]
        sm = s['smile']
        if s['mouth'] < 0.12:
            cv2.polylines(frame, [T(quad(P(-mw, -sm * 0.02), P(0, 0.02 + sm * 0.03), P(mw, -sm * 0.02)))], False, INK, int(lw * 1.4) or 1, cv2.LINE_AA, 4)
            return
        h = 0.03 + s['mouth'] * 0.14
        shape = np.vstack([quad(P(-mw, -sm * 0.02), P(0, -0.012), P(mw, -sm * 0.02)),
                           quad(P(mw, -sm * 0.02), P(mw * 0.9, h), P(0, h)),
                           quad(P(0, h), P(-mw * 0.9, h), P(-mw, -sm * 0.02))])
        cv2.fillPoly(frame, [T(shape)], (46, 31, 110), cv2.LINE_AA, 4)
        mask = np.zeros(frame.shape[:2], np.uint8)
        cv2.fillPoly(mask, [T(shape)], 255, cv2.LINE_AA, 4)
        layer = frame.copy()
        cv2.fillPoly(layer, [T(ell(cx, cy + h, mw * 0.65, h * 0.45))], (127, 115, 232), cv2.LINE_AA, 4)
        cv2.fillPoly(layer, [T([P(-mw, -0.02), P(mw, -0.02), P(mw, 0.002), P(-mw, 0.002)])], (255, 255, 255), cv2.LINE_AA, 4)
        m = (mask.astype(np.float32) / 255)[..., None]
        frame[:] = (frame * (1 - m) + layer * m).astype(np.uint8)
        cv2.polylines(frame, [T(shape)], True, INK, int(lw * 1.4) or 1, cv2.LINE_AA, 4)
