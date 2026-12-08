# Airbender arrow on a pinned Zoom participant: v1.0.0, 2026-12-07 22:40

**What it does:** you pin someone in Zoom. The standalone camera reads that Zoom window, not your webcam. It draws the arrow on their face and sends the result to **OBS Virtual Camera**. You pick that as your camera in Zoom.

## Run it
1. In Zoom, pin the person (right-click their video → **Pin**). Keep the Zoom meeting window open. Other windows can cover it, but don't minimize it.
2. Run:
   `C:\fable5\software\2026-12-airbender-arrow-obs-v1\standalone\.venv\Scripts\pythonw.exe C:\fable5\software\2026-12-airbender-arrow-obs-v1\standalone\airbender_cam.py --window "Zoom Meeting"`
3. In Zoom, go to **Video → Camera** and pick **OBS Virtual Camera**. If OBS is running with its own Virtual Camera turned on, stop that first.

Options:
- `--window "<text>"`: picks the first window whose title contains this text.
- `--crop top,right,bottom,left`: how much to cut off each edge, as fractions. The default `0.06,0,0.10,0` removes Zoom's title bar and toolbar.
- `--width/--height`: the output size, 1280x720 by default.

The dark bars around the pinned video are cut off automatically. If the window disappears, the camera keeps showing the last frame, so Zoom never drops it.

## Code
- `C:\fable5\software\2026-12-airbender-arrow-obs-v1\standalone\window_capture.py` (new). It grabs the window with PrintWindow (PW_RENDERFULLCONTENT), trims the dark bars and scales the result to fill a fixed size. It uses ctypes only, with no new packages.
- `C:\fable5\software\2026-12-airbender-arrow-obs-v1\standalone\airbender_cam.py`. Adds the `--window` and `--crop` options.

## Test
- **Test setup:** a fake "Zoom Meeting" window. OpenCV plays `test\jeff720.y4m` at 1:1 pixels with Zoom-grey bars around it.
- **Window mode:** run with `--window "Zoom Meeting" --no-vcam --frames 300`. The face was found in 292 of 300 frames at 14 fps, and the arrow sat on the forehead. Screenshot: `2026-12-07-zoom-window-test.png`.
- **Same clip read directly (`--test-video`), for comparison:** the face was found in 295 of 300 frames.
- **Virtual camera:** in window mode, it opened "OBS Virtual Camera" (obs backend) and sent frames. bridge_cam.py was started again afterwards.
- **Black bars:** the face model misses faces when the frame has black bars around it. Window mode therefore scales the video to fill the frame and cuts off the overflow (`cover`); it never letterboxes.
- **Stretched video:** the face model also misses faces that are stretched. The first test player stretched the video and the face was found in 0 frames. Zoom keeps the video's shape, so this shouldn't happen in a real call.
- **Virtual camera read-back (23:00):** `airbender_cam.py --test-video test\jeff720.y4m` sent its output to OBS Virtual Camera. A second process, `standalone\_test\window\read_vcam.py`, read that camera back: 447 frames at 1280x720, with up to 1,895 arrow-blue pixels in one frame. The window-mode output had about 1,940. Screenshot: `2026-12-07-vcam-readback.png`.
- **Real Zoom attempt (22:52–23:02), not finished:**
  - Zoom Workplace 7.1.9 on this PC is signed out, and AI never types passwords.
  - Zoom's test meeting (zoom.us/test) lets in only one person. A test guest (`test\zoom-guest.js`: Playwright Chromium with a video file as its webcam) got the meeting link, but its "Join from browser" click did nothing.
  - The desktop app opened its device-test screen, then froze ("Zoom is not responding").
  - Everything AI started was stopped, and bridge_cam.py was restarted (23:02:38, page connected).
- **Still to do:** one real two-person Zoom call. The steps are on the questions page (`airbender-zoom-real-call-2026-12-07`). If Jeff signs in to Zoom and starts a meeting, `test\zoom-guest.js` can join as the second person and AI can run the whole chain.

## NDI Tools
NDI Tools 6.4.0.2 is installed (winget `NDI.NDITools`, exit 0, 2026-12-07 22:48), in `C:\Program Files\NDI\NDI 6 Tools`. It is free. **NDI Webcam Input** turns a Zoom NDI feed into a camera Windows can see, so on plans that have NDI you can use `--cam "NDI Webcam"` instead of `--window`.
