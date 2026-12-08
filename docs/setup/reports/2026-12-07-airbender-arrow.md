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
