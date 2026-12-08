import time, cv2
import airbender_cam as A
from window_capture import WindowCapture
cap=WindowCapture('Zoom Meeting',1280,720,log=print)
det=A.ZoomedDetector(A.make_landmarker()); t0=time.monotonic(); n=found=0; roi=0; last=-1
for i in range(200):
    ok,f=cap.read()
    if i%30==0: det.person.feed(f)
    ts=max(int((time.monotonic()-t0)*1000),last+1); last=ts
    l=det.detect(f,ts); found+= l is not None; roi+= det.roi is not None
    if i==100: cv2.imwrite('_test/window/live100.png',f)
print('found',found,'roi-locked',roi,'mask', None if det.person.mask is None else det.person.mask.mean())
