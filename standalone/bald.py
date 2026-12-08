"""Airbender Arrow - bald effect for the standalone camera - v1.4.0 - 2026-12-07
Same method as web/bald.js: hair segmenter + skull dome + forehead skin colour + background fill.
"""
from __future__ import annotations

import math
import os

import cv2
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.path.abspath(os.path.join(HERE, '..', 'web', 'vendor', 'hair_segmenter.tflite'))

OVAL_UPPER = [234, 127, 162, 21, 54, 103, 67, 109, 10, 338, 297, 332, 284, 251, 389, 356, 454]
FACE_LOW = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
BROWS = [300, 293, 334, 296, 336, 107, 66, 105, 63, 70]
SKIN_SPOTS = [151, 108, 337, 9, 69, 299]
SEG = 256          # hair finder input size
SEG_EVERY = 3      # run the hair finder on every 3rd frame, reuse the mask in between


class Bald:
    def __init__(self):
        import mediapipe as mp
        from mediapipe.tasks import python as mpt
        from mediapipe.tasks.python import vision
        self.mp = mp
        self.seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=mpt.BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.VIDEO,
            output_confidence_masks=True, output_category_mask=False))
        self.person_seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
            base_options=mpt.BaseOptions(model_asset_path=MODEL.replace('hair_segmenter', 'selfie_segmenter_landscape')),
            running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True, output_category_mask=False))
        self.person_raw = None
        self.skin = None
        self.frame = 0
        self.last_ts = -1
        self.smooth: dict[int, np.ndarray] = {}
        self.hair_raw = None

    def reset(self):
        self.smooth.clear()
        self.hair_raw = None
        self.person_raw = None

    def px(self, lms, i, W, H):
        v = np.array([lms[i][0] * W, lms[i][1] * H, lms[i][2] * W])
        k = self.smooth.get(i)
        if k is None:
            self.smooth[i] = v
            return v
        k += 0.5 * (v - k)
        return k

    def sample_skin(self, frame, lms, W, H, w):
        """Grid of patches over the forehead; drop darkest/brightest quarter, average the rest."""
        P = lambda i: self.px(lms, i, W, H)
        top, chin = P(10)[:2], P(152)[:2]
        u = top - chin
        u = u / (np.linalg.norm(u) or 1)
        rv = np.array([-u[1], u[0]])
        brow = np.mean([P(i)[:2] for i in BROWS], axis=0)
        r = max(2, round(w * 0.015))
        cols = []
        for a in (0.3, 0.5, 0.7):
            for b in (-0.16, -0.06, 0.06, 0.16):
                x, y = brow + (top - brow) * a + rv * b * w
                patch = frame[max(0, int(y - r)):int(y + r), max(0, int(x - r)):int(x + r)]
                if patch.size:
                    cols.append(patch.reshape(-1, 3).mean(0))
        if len(cols) < 3:
            return
        cols.sort(key=lambda c: c.sum())
        mid = cols[len(cols) // 4: math.ceil(len(cols) * 3 / 4)]
        m = np.mean(mid, axis=0)
        self.skin = m if self.skin is None else self.skin + 0.2 * (m - self.skin)
    def draw(self, frame, lms, S, ts):
        H, W = frame.shape[:2]
        L = lambda i: self.px(lms, i, W, H)
        left, right, top, chin = L(234), L(454), L(10), L(152)
        w = float(np.linalg.norm(right - left))
        if w < 30:
            return
        if self.frame % 10 == 0 or self.skin is None:
            self.sample_skin(frame, lms, W, H, w)
        self.frame += 1

        c = (left[:2] + right[:2]) / 2
        u2 = top[:2] - chin[:2]
        u2 = u2 / (np.linalg.norm(u2) or 1)
        along = lambda p: float(np.dot(p[:2] - c, u2))

        # skull: 3D ellipsoid in the head frame, hairline on its surface; its outline above
        # ear level (seen from the camera) is the bald dome, so it turns with the head
        r3 = (right - left) / (np.linalg.norm(right - left) or 1)
        up_raw = top - chin
        u3 = up_raw - r3 * np.dot(up_raw, r3)
        u3 /= np.linalg.norm(u3) or 1
        f3 = np.cross(r3, u3)
        f3 /= np.linalg.norm(f3) or 1
        if f3[2] > 0:
            f3 = -f3
        ds = S['domeSize']
        ra, rf, ru = 0.52 * w * ds, 0.62 * w * ds, 0.7 * w * ds
        ph = math.radians(30)
        C = top - f3 * 0.62 * w * math.cos(ph) - u3 * 0.7 * w * math.sin(ph)
        h_ear = float(np.dot((left + right) / 2 - C, u3)) - 0.05 * w
        el0 = math.asin(max(-1.0, min(1.0, h_ear / ru)))
        els = el0 + (math.pi / 2 - el0) * np.linspace(0, 1, 9)
        azs = np.radians(np.arange(0, 360, 12))
        E, A = np.meshgrid(els, azs)
        x, y, z = ra * np.cos(E) * np.cos(A), rf * np.cos(E) * np.sin(A), ru * np.sin(E)
        P3 = C + x[..., None] * r3 + y[..., None] * f3 + z[..., None] * u3
        dome = cv2.convexHull(P3[..., :2].reshape(-1, 2).astype(np.float32)).reshape(-1, 2).astype(np.float64)
        lift = 0.05 * w
        face = np.array([L(i)[:2] for i in FACE_LOW] + [L(i)[:2] + u2 * lift for i in BROWS])

        pts = np.vstack([dome, face])
        x0, y0 = pts.min(0)
        x1, y1 = pts.max(0)
        side = max(x1 - x0, y1 - y0) * 1.25
        bs = int(round(min(side, W, H)))
        bx = int(round(max(0, min(W - bs, (x0 + x1) / 2 - bs / 2))))
        by = int(round(max(0, min(H - bs, (y0 + y1) / 2 - bs / 2))))
        if bs < 32:
            return
        box = frame[by:by + bs, bx:bx + bs]
        off = np.array([bx, by])
        # masks are worked out at <= 320 px and scaled up at the end (fast at 1080p)
        n = min(bs, 320)
        q = n / bs
        small = cv2.resize(box, (n, n), interpolation=cv2.INTER_AREA)

        # hair mask (box-relative, so it can be reused for a couple of frames while the head moves)
        if self.hair_raw is None or self.frame % SEG_EVERY == 0:
            crop = cv2.resize(box, (SEG, SEG), interpolation=cv2.INTER_AREA)
            ts = max(ts, self.last_ts + 1)
            self.last_ts = ts
            res = self.seg.segment_for_video(self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)), ts)
            masks = res.confidence_masks
            self.hair_raw = masks[1 if len(masks) > 1 else 0].numpy_view().astype(np.float32).copy()
            pres = self.person_seg.segment_for_video(self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)), ts)
            self.person_raw = pres.confidence_masks[0].numpy_view().astype(np.float32).copy()
        hair = self.hair_raw
        hair = cv2.resize(np.clip(hair * 1.25, 0, 1), (n, n))
        feather = max(1.0, w * 0.012 * q)

        def poly_mask(p, blur):
            m = np.zeros((n, n), np.float32)
            cv2.fillPoly(m, [np.round((p - off) * q * 16).astype(np.int32)], 1.0, cv2.LINE_AA, shift=4)
            if blur:
                k = int(blur) * 2 + 1
                m = cv2.GaussianBlur(m, (k, k), 0)
            return m

        dome_m = poly_mask(dome, feather)
        face_m = poly_mask(face, feather * 3)

        # background fill for hair outside the head
        fill_a = None
        if S['baldFill'] > 0:
            head = np.maximum(poly_mask(dome, 0), poly_mask(face, 0))
            outside = ((hair > 0.35) & (head < 0.5)).astype(np.float32)
            if outside.any():
                N = 128
                sm = cv2.resize(small, (N, N)).astype(np.float32)
                valid = ((cv2.resize(hair, (N, N)) < 0.15) & (cv2.resize(head, (N, N)) < 0.05)).astype(np.float32)
                num = cv2.blur(sm * valid[..., None], (13, 13))
                den = cv2.blur(valid, (13, 13))
                for _ in range(2):
                    num, den = cv2.blur(num, (9, 9)), cv2.blur(den, (9, 9))
                d3 = den[..., None]
                fill = cv2.resize(np.where(d3 > 1e-3, num / np.maximum(d3, 1e-3), sm), (n, n))
                a = cv2.dilate(outside, np.ones((3, 3), np.uint8))
                k = int(feather) * 2 + 1
                fill_a = cv2.GaussianBlur(a, (k, k), 0) * S['baldFill'] * float(den.max() > 0)

        # scalp mask: hair (grown) + whole dome fading in above the brows, inside dome, outside face
        k = int(feather * 1.5) * 2 + 1
        hair_g = np.clip(cv2.GaussianBlur(hair, (k, k), 0) * 1.6, 0, 1)
        brow_along = max(along(L(i)) for i in BROWS)
        g0, g1 = along(top) * 0.25 + brow_along * 0.75, along(top) + 0.04 * w
        yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / q
        al = (xx + bx - c[0]) * u2[0] + (yy + by - c[1]) * u2[1]
        ramp = np.clip((al - g0) / max(g1 - g0, 1), 0, 1)
        m = hair_g + ramp * (1 - hair_g)
        person = cv2.resize(np.clip(self.person_raw * 1.2, 0, 1), (n, n)) if self.person_raw is not None else 1.0
        m = m * dome_m * (1 - face_m) * person  # never outside the real head
        # shaded skin layer
        if S.get('skinPick') and len(S.get('skinColor', '')) == 7:  # picked in the controller (hex RGB)
            h = S['skinColor']
            sk = np.array([int(h[5:7], 16), int(h[3:5], 16), int(h[1:3], 16)], np.float32)
        else:
            sk = self.skin if self.skin is not None else np.array([140, 160, 200], np.float32)
        b = 1 + S['skinBrightness']
        wm = S['skinWarmth'] * 0.18
        base = np.array([sk[0] * b * (1 - wm), sk[1] * b, sk[2] * b * (1 + wm)], np.float32)  # BGR
        dome_top = max(along(p) for p in dome)
        hx, hy = c + u2 * dome_top * 0.62 - off
        dist = np.sqrt((xx - hx) ** 2 + (yy - hy) ** 2) / (w * 0.75)
        shine = S['shine']
        stops = np.array([0, 0.4, 0.75, 1.0]), np.array([1 + 0.08 * shine, 1.0, 0.95, 0.86])
        shade = np.interp(np.clip(dist, 0, 1), *stops).astype(np.float32)
        layer = np.clip(shade[..., None] * base, 0, 255)
        # combine at low res, then scale the result up onto the frame
        out = small.astype(np.float32)
        if fill_a is not None:
            fa = fill_a[..., None]
            out = out * (1 - fa) + fill * fa
        a = m[..., None]
        out = out * (1 - a) + layer * a
        alpha = np.maximum(m, fill_a if fill_a is not None else 0)
        up = cv2.resize(out, (bs, bs), interpolation=cv2.INTER_LINEAR)
        ua = cv2.resize(alpha, (bs, bs), interpolation=cv2.INTER_LINEAR)[..., None]
        box[:] = (box * (1 - ua) + up * ua).astype(np.uint8)