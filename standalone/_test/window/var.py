import sys, cv2, numpy as np
import airbender_cam as A
from window_capture import letterbox
c=cv2.VideoCapture('../test/jeff720.y4m'); c.set(1,60); ok,raw=c.read()
live=cv2.imread('_test/window/live100.png')
inner=live[:, 110:1170]
cands={'raw':raw,'raw_lb_1060':letterbox(cv2.resize(raw,(1060,596)),1280,720),'live':live,'live_inner':inner,'live_flip':cv2.flip(live,1)}
for k,img in cands.items():
    det=A.ZoomedDetector(A.make_landmarker()); n=0
    for i in range(80):
        if i%30==0: det.person.feed(img)
        n+= det.detect(img,i*33+1) is not None
    print(k, img.shape, n, flush=True)
