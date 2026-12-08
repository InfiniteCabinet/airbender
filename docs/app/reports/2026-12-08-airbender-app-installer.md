# Airbender app + installer: v1.0.0, 2026-12-08 00:40

**What:** Airbender is now an app anyone can install. It doesn't need OBS. The installer adds a camera named **Airbender** that Zoom, Meet and other apps can pick.

- **Download site:** https://airbender-camera.netlify.app (Angular, no Netlify badge)
- **Code:** https://github.com/InfiniteCabinet/airbender (private, like the rest of the org)
- **Installer:** `C:\fable5\software\2026-12-airbender-arrow-obs-v1\installer\Output\Airbender-Setup-1.0.0.exe` (30.6 MB). The live download is byte-for-byte the same file.

## What a user gets
- **Install:** one UAC prompt. It installs Airbender to `C:\Program Files\Airbender` and registers the camera as "Airbender" for both 64-bit and 32-bit apps. It also adds these shortcuts:
  - Start menu: **Airbender**, **Airbender Controller**, **Airbender Preview**, **Quit Airbender**, Uninstall.
  - A desktop shortcut, **Airbender**.
  - An optional "start when I sign in" item.
  - `airbender://` links.
- **Running:** Airbender shows a blue arrow icon in the tray. The tray menu has Open controller, Preview and Quit.
- **Controller app bar:**
  - Camera status ("pick the camera named Airbender").
  - A **Webcam** picker. Virtual cameras (NDI, OBS, Airbender) are never picked automatically.
  - Buttons: **Preview**, **Pause/Resume** (frees the webcam), **Restart**, **Troubleshoot**, **Quit**.
  - If Airbender stops while the controller is open, the controller offers **Start Airbender**.
- **Troubleshoot panel:**
  - Lists the apps that Windows says are using a camera right now, checked against running processes. It labels stale entries.
  - **Close** buttons for those apps.
  - **Reset camera service**, which restarts the Windows Frame Server and asks for admin.
  - Camera privacy settings, and a tip to unplug and replug the webcam.
- **When the webcam fails:** the Airbender camera shows a "Webcam problem" card with the reason. It never shows an endless "Loading…".

## Arrow holes (Jeff: "the line has to stop at the tip")
- **Cause:** the arrow is one filled outline. With a long head or a high tip, points on the shaft over the scalp landed on screen past the arrowhead's base. The outline then crossed itself, and each crossing filled as a hole.
- **Fix:** `web/arrow.js` cuts the shaft where it reaches the arrowhead base on screen. The shaft is also never wider than the head. The same width limit is in `web/fx.js` and `web/anime.js`.
- **Test:** `test/arrow-holes-test.js` drives the real page through 324 extreme setting combinations and checks the outline for self-crossings.
  - Old code: 195 of 324 crossed.
  - New code: 0 of 324. The test was run three times, the last on the final code.
  - Screenshot: `2026-12-08-arrow-extreme-settings.png`.
- **New-install defaults:** lift 0 and head length 1 (left in `2026-12-08-arrow-defaults-compare.png`). Jeff's tuned look (right: lift 0.5, head length 1.81) puts the head over the whole forehead, so very little shaft shows. Jeff's own settings are unchanged.

## Zoom test
- **Passed:** Zoom Workplace 7.1.9 lists **Airbender** as a camera. With it selected, Zoom's video preview shows the arrow live (`2026-12-08-zoom-airbender-camera.png`, 4,189 arrow-blue pixels). Zoom's camera was then set back to OBS Virtual Camera.
- **Not done:** the older "arrow on a **pinned** Zoom person" mode (`standalone\airbender_cam.py --window`) in a real two-person call. Zoom here is signed out, and AI never types passwords. The steps are on the questions page (`airbender-zoom-real-call-2026-12-07`).

## Tests run
| Check | Result |
|---|---|
| Upgrade while a browser is open | First try (UAC accepted) rolled back: Chrome had `UnityCaptureFilter64.dll` loaded, so the file couldn't be replaced. Fixed in `installer/airbender.iss`: the installer now skips a filter DLL that is already there at the same size, and if a different one is locked it replaces it at the next reboot. Rebuilt installer is live on the site (hash matches) |
| First install (UAC accepted) | Setup exit 0. DirectShow lists "Airbender" (64- and 32-bit). The installed app sent frames, and they read back through `ffmpeg -f dshow -i video="Airbender"` |
| Packaged exe (`app\dist\Airbender\Airbender.exe`) with the test clip | 27 fps. The camera read back with 16,296 arrow-blue pixels (`2026-12-08-airbender-camera-readback.png`) |
| `test\app-ui-test.js` against the exe | All five app-bar buttons present; Troubleshoot panel; Pause card; Preview stream at 1280x720; no page errors |
| Second launch, `--preview`, `--quit` | Single instance holds. `--quit` leaves 0 Airbender processes and 0 hidden Edge windows |
| Force-kill Airbender | Its hidden Edge dies with it (kill-on-close job object), so no stray page keeps feeding the camera |
| Real webcam (C922) | **Fails on this PC:** even ffmpeg gets "I/O error". Windows still records OBS (not running) as using the camera. The app shows the "Webcam problem" card and lists the webcams (`2026-12-08-webcam-problem-card.png`). Fix: Troubleshoot → Reset camera service, or unplug and replug the C922 |
| Site at 375x667, 390x844 and 1920x1080 | No badge, no sideways scroll, images load, download link works (`site-phone.png`, `site-desktop.png`). Headers: `application/vnd.microsoft.portable-executable`, attachment |

## Parked (needs Jeff)
- **Final reinstall and uninstall test:** the rebuilt installer's UAC prompt went unanswered twice more (exit 2). The machine still has the first build installed. Run `C:\fable5\software\2026-12-airbender-arrow-obs-v1\installer\Output\Airbender-Setup-1.0.0.exe` once and click Yes. That adds the `airbender://` link and the Preview shortcut.
- **Code signing:** costs money. SmartScreen warns until the installer is signed. The question is on the questions page (`airbender-code-signing-2026-12-08`). Nothing was bought.
- **Pinned-person Zoom call:** see the Zoom test above.

## Known limits
- **Idle image:** when Airbender isn't running, apps that keep the camera open see the Unity Capture filter's own idle image.
- **New Microsoft Teams:** may list only hardware cameras. The site says so.
- **Build:** `pwsh -File app\build.ps1`. Deploy: `pwsh -File site\deploy.ps1` (the site ID is in `site\netlify-site.json`).
