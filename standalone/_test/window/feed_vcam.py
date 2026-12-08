"""Test helper: loop a video file into OBS Virtual Camera (stands in for a remote Zoom participant)."""
import sys, time, cv2, pyvirtualcam
cap = cv2.VideoCapture(sys.argv[1]); secs = float(sys.argv[2]) if len(sys.argv) > 2 else 600
with pyvirtualcam.Camera(1280, 720, 30, fmt=pyvirtualcam.PixelFormat.BGR) as cam:
    print('feeding', cam.device, flush=True)
    end = time.time() + secs
    while time.time() < end:
        ok, f = cap.read()
        if not ok:
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0); continue
        cam.send(cv2.resize(f, (1280, 720))); cam.sleep_until_next_frame()
