# Airbender: Restart server, caption line, skin colour, WAZZZUP contrast (2026-12-08)

Jeff asked for four things:
- "I need something that (re)starts the server in the controller in the app"
- "do a better job of picking an avg color of my skin - you have the wireframe - find the most common color"
- "a checkbox that adds a line to the video - no GCM tokens were spent in the making of this plug-in that I can position on the screen up down left right, adjust font size etc"
- "the wazzup to be higher contrast the red and black are muddled"

## What changed
- **Restart server** is a new button in the controller's app bar. It restarts the whole Airbender app: the server, the effect page and the camera.
  - The old process starts a new one with `--after <pid>` and exits. The new one waits for the old one to end, then takes over the ports.
  - The open controller reconnects by itself. When Airbender isn't running at all, the controller still shows the **Start Airbender** link.
  - Code: `app/airbender.py` (`/api/restart-app`, `relaunch_after_exit`, `wait_for_pid`).
- **Skin colour = the most common colour on the face.** The new `web/skin.js` reads the face outline from the landmark wireframe and cuts out the eyes with brows, and the lips.
  - It samples the pixels inside (about 6000 per frame) into a 16-level RGB histogram. The bin with the most pixels, counting its neighbours too, wins, and the result is the mean of those real pixels.
  - Shadows, shine, stubble and glasses rims are each a minority, so they lose the vote.
  - Used by the bald dome (`web/bald.js`) and the 2D/3D faces (`web/anime.js`). In the controller's Bald tab, the auto button is now labelled "Auto: most common face colour".
- **Caption tab** in the controller has:
  - a checkbox ("Show a line of text on the video"), off by default
  - the text, pre-filled with "no GCM tokens were spent in the making of this plug-in"
  - a text colour
  - sliders for **Left / right**, **Up / down** and **Font size** (30% to 400%; 100% = 4% of the picture height)
  - The line is drawn on top of everything, with a dark outline, kept fully on screen, and shrunk to fit the width. Settings: `caption`, `captionText`, `captionX`, `captionY`, `captionSize`, `captionColor` (in both `server.js` and `app/airbender.py`).
- **WAZZZUP!** now has solid black letters on the white bubble, with a red comic drop shadow kept apart from the black by a white gap. Before, red letters had a black edge, which smeared in compressed video. Code: `web/fx.js`.

## Checks
`test/app-caption-skin-test.js` ran on the app from source, using the face video `test/jeff720.y4m` as the webcam. ALL PASS:

| Check | Result |
|---|---|
| Skin colour | Most common face colour [99,103,137] vs the average of plain cheek/forehead/nose pixels [122,115,150]: distance 29. That video has a strong blue cast from the room, so both read bluish. Use "Skin lighter / darker" and "Skin cooler / warmer" to nudge it |
| Caption | Drawn at bottom centre, top left (70%) and middle (250%) where set; no page error |
| Controller | Caption tab checkbox, text box and sliders present; Bald tab shows the new auto label |
| Restart server | A new process came up with a new pid, and the open controller reconnected with its app bar back |

The app and installer were rebuilt, the site was redeployed, and the live installer hash matches the local build.

Screenshots:
- `wazzup-contrast.png`
- `caption-line.png`
- `controller-caption-tab.png`
- `controller-restart-server.png`

## Notes
- **Settings after the test:** the test set the scene to Bald and the skin to auto, then put the caption settings back to their defaults (caption off). Jeff's tuned lift 0.5 and arrowhead length 1.81 are unchanged.
- **Mirroring:** in the Airbender camera the caption reads normally to the other people in a call. Zoom mirrors your own self-view by default, so it looks backwards to you only. Turn off Zoom's "Mirror my video" to see it the right way round.
- **Still parked:** the installed copy (`C:\Program Files\Airbender`) is the older build until Jeff runs the installer and clicks Yes on the admin prompt.

## Repackaged as 1.1.0 (2026-12-08)
- **Version:** 1.1.0 (`app/airbender.py`, `installer/airbender.iss`, site). The installer is `installer\Output\Airbender-Setup-1.1.0.exe`, live at https://airbender-camera.netlify.app (the downloaded file matches the local build).
- **Installed on this PC:** setup exit 0, and the installed exe is the same file as the build. The "Airbender" camera is registered, the `airbender://` link is registered, and all five Start menu shortcuts are there. `airbender://start` started the installed app.
- **New watchdog:** on the first launch after an install, the effect page sometimes never connected (no error shown). Airbender now restarts the page if it hasn't connected within 30 s, and waits longer before each retry. Seen working: "did not connect in 30 s: restarting it (try 1)", then "page connected" 2 s later, then 21.9 fps.
- The controller window title no longer shows an old version number.

## Zip download for blocked networks (2026-12-08)
- **Where:** the site now offers https://airbender-camera.netlify.app/downloads/Airbender-Setup-1.1.0.zip under the main button. It holds the same installer plus `README.txt`; `site/deploy.ps1` builds it on every deploy.
- **Checked:** the zip downloads as `application/zip` (attachment, 30.1 MB), unzips to the same installer as the build (hash matches), and the link shows at phone and desktop sizes.
- **Not disguised:** this is a plain zip. Networks that also scan inside zips will still catch the installer, and the camera needs admin rights, so locked-down PCs need IT to install it.
