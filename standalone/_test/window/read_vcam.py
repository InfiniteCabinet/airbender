"""Test helper: read frames back from OBS Virtual Camera, save one, report arrow-blue pixels."""
import sys, time, cv2, numpy as np
from pygrabber.dshow_graph import FilterGraph
names = FilterGraph().get_input_devices()
idx = next(i for i, n in enumerate(names) if 'obs virtual' in n.lower())
cap = cv2.VideoCapture(idx, cv2.CAP_DSHOW)
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280); cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
best, best_n = None, -1
end = time.time() + float(sys.argv[2] if len(sys.argv) > 2 else 15)
frames = 0
while time.time() < end:
    ok, f = cap.read()
    if not ok:
        continue
    frames += 1
    hsv = cv2.cvtColor(f, cv2.COLOR_BGR2HSV)
    # arrow is light blue (58b7ff): hue ~100-110 in OpenCV, high saturation and value
    n = int(cv2.inRange(hsv, (95, 120, 200), (112, 255, 255)).sum() // 255)
    if n > best_n:
        best, best_n = f, n
cv2.imwrite(sys.argv[1], best)
print(f'{names[idx]}: {frames} frames read, {best.shape[1]}x{best.shape[0]}, most arrow-blue pixels in a frame: {best_n}')
