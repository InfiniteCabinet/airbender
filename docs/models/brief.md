# Dance-off brief: build your own airbender character (2D and 3D) — v1.0 — 2026-12-07

Jeff runs a live webcam avatar: face tracking (MediaPipe FaceLandmarker) drives a cartoon character that replaces his
head in the video (Zoom/Teams virtual camera). Jeff wants each AI (Fable, Codex, Grok) to build its own character, then
he picks the winner live from a row of buttons. Your name below is `<NAME>`.

**Target look:** `test/ref/jeff-target.png` (served at `/_test/ref.png`): the bald airbender monk boy from the cartoon:
round tall skull, big C-shaped ears, a wide steel-blue arrow (`#6f8fb0`-ish) from the back of the crown down to a
point between the brows, thick dark brows, big brown eyes with a white highlight, small nose with a nostril curve, a
wide gentle smile, thick black outlines, flat cel shading, gold V collar with flared points over an orange robe.
More stills: `test/ref/aang-*.png`, `test/ref/ref-sheet.jpg`. It must NOT look like a map pin (no pointed chin).

## Deliverable A: 2D face — `web/models2d/<NAME>.js`

```js
export class Anime {
  reset() {}                                      // face was lost and came back: drop smoothing
  draw(ctx, lms, W, H, S, skinRgb, blend) {}      // paint over the camera frame already in ctx
}
```
- `lms`: 478 MediaPipe face landmarks, `{x, y, z}` normalized to the frame (x*W, y*H in pixels).
- `blend`: MediaPipe blendshape scores by name (`jawOpen`, `eyeBlinkLeft`, `mouthSmileLeft`, `browInnerUp`, …) plus
  `tongueOut` 0..1 (from a picture check). May be null.
- `S`: settings. `S.arrow` (draw the arrow), arrow shape sliders `S.width` (~1.3), `S.head` (~1), `S.headLength`
  (~1.81), `S.lift` (~0.5, arrow tip height), `S.animeSize` (~1.1 overall size), `S.animeLine` (~1 outline weight).
  `skinRgb`: Jeff's picked skin colour `[r,g,b]` or null; keep a warm cartoon tan either way.
- Must cover Jeff's whole real head (hair, ears, chin) and his shoulders (collar + robe), follow position, size,
  roll, turn (yaw) and nod (pitch), blink, look around (irises: landmarks 468 / 473), brows, talk, smile, tongue out.
- Under ~4 ms a frame. The old one, `web/anime.js`, shows the landmark plumbing but looks bad; don't copy its look.
- Check: `node test/studio2d-shot.js test/render/<NAME>-2d.png <NAME>` draws yours on Jeff's 9 recorded poses plus
  talk, tongue out and eyes closed, beside the reference. Look at the PNG and iterate until it matches the reference.

## Deliverable B: 3D face — `web/models/<NAME>.js`

Same API as `web/face3d.js`: `export class Face3D` with `constructor(canvas)`, `update(lms, blend, W, H, S, skinRgb,
eyeHex, mat)`, `studio(S, skinHex, eyeHex, W, H, yawDeg, pitchDeg, blend)`, `clear()`, `debug`, `renderer`
(a THREE.WebGLRenderer on that canvas). Import three the way face3d.js does. `mat` is MediaPipe's facial
transformation matrix (column-major 4x4) for head rotation. You may reuse face3d.js's pose plumbing (matrix to
rotation, size and position from landmarks) but model your own character in three.js: toon shading, ink outlines,
full outfit covering both shoulders and the upper chest (orange robe, gold collar), tongue on `blend.tongueOut`,
blinks, gaze, talk, smile. Under 40k triangles; it shares the page with face tracking at 15+ fps.
- Check: `node test/studio-shot.js test/render/<NAME>-3d.png "{}" <NAME>` renders 9 views (front, 3/4, profile, up,
  down, talk, tongue) beside the reference. Iterate until it matches from every angle.

## Optional: `setGlow(v)` (0..1)
Jeff has an "Avatar state" button: the eyes and the arrow glow white-blue. A shared overlay already adds a glow from
the landmarks; implement `setGlow` on either class if you can make it look better inside your model.

## Rules
- Write only `web/models2d/<NAME>.js`, `web/models/<NAME>.js` and PNGs `test/render/<NAME>-*`. Edit nothing else, no
  git commits, no npm installs. The server at http://127.0.0.1:10877 is already running and serves `web/`.
- Do 2D first (Jeff is waiting on it), then 3D.
- End with a short summary: what you built, the PNG paths, and what still looks off.
