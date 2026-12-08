# Airbender — v1.0.0 — 2026-12-08

## The installable app (no OBS)
Download: https://airbender-camera.netlify.app (Windows 10/11, 64-bit). It installs `Airbender.exe` and a virtual camera
named **Airbender**. Pick that camera in Zoom, Meet and other apps.
- `app/airbender.py`: the whole app. It serves `web/` and the settings API on 127.0.0.1:38877, runs the effect page in a
  hidden Edge window (frames come back on ws 38878 with a per-run token) and sends them to the Airbender camera. It also
  adds a tray icon and opens the controller and preview windows. The hidden Edge sits in a kill-on-close job object.
- `app/camera_doctor.py`: the controller's **Troubleshoot** panel. It lists the apps using a camera and can close them.
  It can also reset the Windows camera service.
- `installer/airbender.iss`: the Inno Setup script. It registers the MIT Unity Capture filter (`installer/camera`) under
  the name "Airbender", plus `airbender://` links and the shortcuts (Airbender, Airbender Controller, Airbender Preview,
  Quit Airbender).
- Build: `pwsh -File app\build.ps1`. Deploy the site: `pwsh -File site\deploy.ps1` (Angular site in `site/`).
- Run options: `Airbender.exe [--background | --controller | --preview | --quit]`. Testing: `--no-tray --test-video file.mp4`.

# Airbender Arrow for OBS — v1.0.0 — 2026-12-07

Live blue airbender arrow on your head in OBS. The arrow runs from the top of your head, down your forehead, to a point between your brows, and follows your head as you move. It runs fully offline: MediaPipe Face Landmarker files are in `web/vendor`.

## How it works
- `server.js` serves `web/` on http://127.0.0.1:10877. OBS only lets a Browser Source use the webcam when the page comes from localhost.
- The page opens the webcam itself, tracks 468 face points, and draws the video with the arrow on top.
- `install.ps1` does the setup and has already been run on this PC:
  - Adds a hidden startup item, so the server runs at every sign-in.
  - Adds **OBS Studio (Airbender Arrow)** shortcuts to the Start Menu and Desktop. They launch OBS with `--enable-media-stream`.

## Set up in OBS (once)
1. Close OBS, then open it from the **OBS Studio (Airbender Arrow)** shortcut.
2. In your scene, **hide or remove your normal webcam source**. Windows lets only one source use the camera at a time.
3. Click **+ → Browser** and name the source `Airbender Arrow`.
   - URL: `http://127.0.0.1:10877/?cam=c922`
   - Width `1920`, Height `1080`
   - Tick **Shutdown source when not visible**. This frees the camera when the source is hidden.
4. Right-click the source → **Transform → Fit to screen**.

## Options (add to the URL with `&`)
| Option | Default | What it does |
|---|---|---|
| `cam=c922` | first real camera | Picks the camera whose name contains this text |
| `w=1920&h=1080` | 1920x1080 | Camera resolution |
| `mirror=1` | off | Flips the picture horizontally |
| `color=58b7ff` | light blue | Arrow colour (hex, no #) |
| `opacity=0.92` | 0.92 | Arrow opacity, 0 to 1 |
| `glow=1` | 1 | Glow strength (0 = none) |
| `width=1` | 1 | Arrow thickness (1.3 = thicker) |
| `smooth=1` | 1 | Steadiness (2 = steadier but laggier) |
| `debug=1` | off | Shows fps and the tracked points |

Example: `http://127.0.0.1:10877/?cam=c922&color=3fa0ff&width=1.2&glow=1.5`

## Troubleshooting
- **"The camera is busy"**: another OBS source, Zoom, or a similar app is using the webcam. Hide or close it, then right-click the browser source → Refresh.
- **"OBS is not allowing camera access"**: OBS was started without the shortcut. Close it and reopen it with **OBS Studio (Airbender Arrow)**.
- **Page doesn't load**: the server isn't running. Double-click `start-server.vbs`.
- **Choppy**: add `&debug=1` to see the fps. Lower the camera resolution with `&w=1280&h=720`.

## Test
`test/run-test.js` plays a moving test face through a fake webcam in Chromium and saves screenshots: `cd test && node run-test.js`. It needs `test/face.y4m`; see `docs/setup/reports`.
