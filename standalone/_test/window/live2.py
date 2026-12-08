import time, cv2, numpy as np, mediapipe as mp
import airbender_cam as A
from window_capture import WindowCapture
cap=WindowCapture('Zoom Meeting',1280,720,log=print)
lm=A.make_landmarker(); raw=0; t0=time.monotonic()
for i in range(120):
    ok,f=cap.read()
    if i==0: print(f.dtype,f.shape,f.flags['C_CONTIGUOUS'],f.mean())
    img=cv2.cvtColor(f,cv2.COLOR_BGR2RGB)
    r=lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,data=np.ascontiguousarray(img)),int((time.monotonic()-t0)*1000)+i)
    raw+= bool(r.face_landmarks)
    if i==60: cv2.imwrite('_test/window/live60.png',f)
print('raw full-frame detections',raw,'of 120')
