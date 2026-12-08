# Airbender Arrow for OBS: v1.0.0 build report (2026-12-07)

**Ask (Jeff):** a blue airbender arrow on my head in live video, as an OBS plug-in.

## What was built
- `C:\fable5\software\2026-12-airbender-arrow-obs-v1\web\index.html` and `web\arrow.js`: an OBS Browser Source page. It uses MediaPipe Face Landmarker (bundled offline in `web\vendor`) to track the face and paints the arrow. The forehead part follows the real face-mesh points. The part over the top of the head follows a modelled skull curve. One Euro smoothing reduces jitter.
- `server.js`: serves the page on http://127.0.0.1:10877. OBS refuses webcam access to pages loaded as local files.
- `install.ps1` (already run on this PC):
  - Adds a hidden startup item: `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Airbender Arrow server.lnk`, which runs `start-server.vbs`.
  - Adds **OBS Studio (Airbender Arrow)** shortcuts to the Start Menu and Desktop, with `--enable-media-stream`.

## Why it isn't a compiled OBS plug-in
A native plug-in would need a C++ build with a face-tracking model. A Browser Source gives the same result inside OBS and is far quicker to tune.

## Checks run
- Chromium (Playwright) with a fake webcam playing a moving, tilting test face. The arrow was drawn on 95 of 96 frames, with no page errors.
  ![front](2026-12-07-test-front.png) ![tilted](2026-12-07-test-tilted.png)
- I restarted the server through `start-server.vbs` while `flashwatch.ps1` ran. No console window appeared, and the server answered with HTTP 200.

## Not tested (needs Jeff)
- Inside OBS itself, with the c922 and Jeff's face. OBS was open and running without `--enable-media-stream`, so I didn't restart it.
- How it looks on hair and from the side. Seen from the side, the part over the top of the head is an estimate.

## Setup steps for Jeff
See `C:\fable5\software\2026-12-airbender-arrow-obs-v1\README.md`, section "Set up in OBS".

## Tasks (close-out)
- Done: OBS add-on built (page, local server, installer), installer run, browser test passed (95/96 frames), console-flash check passed, git commit 6a22085, PROJECTS.md row added.
- Open (Jeff): reopen OBS from the "OBS Studio (Airbender Arrow)" shortcut, hide the normal webcam source, add the Browser Source as in README.md, and check the look on camera.

## v1.8 — 2026-12-07 19:30

- **No OBS needed.** "Airbender Arrow Camera (no OBS)" now runs `standalone\bridge_cam.py`: a hidden Edge window runs the same page as OBS, and its frames go to the virtual camera "OBS Virtual Camera" (OBS's driver; OBS itself stays closed). Pick that camera in Zoom/Teams. About 15–20 fps on the C922 at 1280x720. `airbender_cam.py` (Python drawing) is the fallback.
- **Pose test coach drawn in the video:** instruction, countdown, a face wireframe coloured red→yellow→green by how close the pose is, animated 3D arrows (turn, nod, tilt, lean-in/back outline, eye/brow/mouth arrows). The picture is always mirrored during the test. The "straight" pose is the calibration. Code: `web\coach.js`; check: `test\coach-test.js` (screenshots in `test\coach\`).
- Commit `ac7076f`.

## v1.8.1 — 2026-12-07 evening: 3D face redone

- Jeff: "the 3d face is still terrible - IT HAS to look like airbender" / "can't look like a google maps marker".
- New head (`web\face3d.js`): round skull, soft rounded jaw (no pointed chin), big round ears, flat cartoon eyes with a thick upper lid, thin arc brows, small nose with a hook line, thin outline, flat cel shading. The blue arrow is always on the bald head. Light peach skin (`web\anime.js` animeSkin: the picked colour only sets how light it is).
- Head rotation now comes from MediaPipe's head-pose matrix.
- Checked on Jeff's recorded poses (`test\poses\2026-12-08T01-27-42-703Z`) with `test\pose-render.js` + `test\sheet.py` → `test\render\face3d-sheet.jpg`.
- The design follows the cartoon's character style from memory. No stills from the show were downloaded.
- Commit `54f77b6`.

## v1.10 — 2026-12-07 night: character modelled first, then posed

- Jeff: "you have to model this in 3d first to get it to match - then the user is just posing / sizing".
- Model studio: `web\studio.html` renders the character alone at 8 angles next to the reference. `test\studio-shot.js` saves it to `test\render\studio.png`. Live tracking only poses and sizes the same model (`Face3D.studio()` / `applyPose()` / `expressions()`).
- Two art-direction rounds from Fable (through the cost gate, job `airbender-3d-face`) plus one independent review from Codex (job `airbender-3d-face-codex`). Grok was out of free usage (parked).
- Changes:
  - The head is taller than it is wide, with face relief (brow ridge, set-back eyes, muzzle, chin) so the profile isn't a ball.
  - Almond brown eyes, thick brows, a nose that sticks out with an ink hook, an ink smile with cheek ticks, forward cupped ears.
  - The arrow is muted steel blue (#6f8da5) and wraps down the back. Constant-width outlines, cel shadow on one side.
  - Clothes: a smooth gold V collar with flared tips, a gold yoke and an orange robe as wide as real shoulders. They follow the head's position and a third of its turn, but not its tilt.
- Reference stills: 12 downloaded from the show's wiki into `test\ref\` (gitignored), plus Jeff's target picture.
- Checked: studio sheet at all angles, and `test\render\face3d-sheet.jpg` (the model tracked on Jeff's 9 recorded poses).

## v1.11 – v1.12: new 2D face, dance-off, tongue, effects (2026-12-07 night)

- **2D face rebuilt** (`web/anime.js` v2.0.0) to match `test/ref/jeff-target.png`: tall round skull, round chin (no point), C-shaped ears, wide steel-blue arrow, thick brows, big eyes, nose curve, wide smile, flat cel shadow, gold V collar and orange robe over the shoulders.
- **Dance-off**: Fable, Codex and Grok each build their own 2D (`web/models2d/<ai>.js`) and 3D (`web/models/<ai>.js`) character from `docs/models/brief.md`. The controller has a **Made by** row (Claude / Fable / Codex / Grok) under 2D face and 3D face; a button stays grey until that AI's file exists. Grok is out of its free usage (questions page `airbender-grok-limit-2026-12-07`).
  - Compare: `python test/danceoff.py` → `test/render/danceoff.jpg`.
  - 2D studio on Jeff's real poses: `web/studio2d.html`, `node test/studio2d-shot.js <png> <ai>` (landmarks from `test/pose-render.js` saved in `web/_test/poses/`).
- **Tongue**: the face tracker has no tongue reading, so `web/tongue.js` checks the picture under the lower lip for tongue-pink vs cheek skin; passed to every model as `blend.tongueOut`. Our 2D and 3D faces show a tongue. A "Stick your tongue out" step was added to the pose test so it can be tuned on Jeff's own face.
- **Effects** (`web/fx.js`, own layer above every scene, controller buttons): *Avatar glow* (the model's own eyes and arrow light up; models report where they are), *Wind* (air streams swirl around head and shoulders, curls drift up), *Air blast* (open mouth wide: rings of air).
- **3D robe** now has sloping shoulders down past the bottom of the picture, so Jeff's shirt is covered.
- Checks: `test/render/fx2d-sheet.jpg`, `test/render/fx3d-sheet.jpg`, `test/render/studio-ours.png`, `test/render/studio2d-ours.png`; `node test/makers-test.js`: Made-by row and Avatar glow button work, 0 page errors.
- Not yet tested on Jeff's face: tongue (needs the new pose step), air blast (needs an open-mouth pose).

## v1.13: dance-off entries in, WAZZZUP! button (2026-12-07 late)

- **Dance-off:** Claude, Fable and Codex each have a 2D and a 3D character; pick live in the controller's **Made by** row. Side-by-side sheet: `test/render/danceoff.jpg` (rows = makers; 2D on Jeff's recorded poses, 3D in the studio). Codex's 3D was redone after a first round with a broken arrow; Codex 3D on Jeff's 9 poses: `test/render/codex3d-poses.jpg`. Fable's own notes: 2D collar plainer than the reference, 3D shoulders bulky. Grok: still out of free usage.
- **WAZZZUP! button** (controller, next to the effects): for ~3 s every character opens its mouth and sticks its tongue out, and a 50s-comic speech bubble (white oval, thick black border, funnel tail to the mouth, red block letters) pops in beside the head. Text stays readable when the picture is mirrored. Check: `node test/wazzup-test.js <pose.jpg> <dir>` → `test/render/wazzup-sheet.jpg`, all 6 cases (3 2D makers, 2 3D makers, mirrored) 0 page errors.

- **Dance-off result (Jeff):** Fable wins. Fable's 2D and 3D are now the defaults (server.js) and the live pick; the other makers stay selectable in the Made-by row.

- **Camera app stuck on Loading (23:05–23:30):** an old camera page from an earlier run stayed open and kept the webcam, so new runs got no picture. Fixed by closing every camera process and starting the app again from its Start Menu shortcut; it runs at about 15 fps with its preview window.
