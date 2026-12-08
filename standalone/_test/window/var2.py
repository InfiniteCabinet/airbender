import cv2, numpy as np
import airbender_cam as A
c=cv2.VideoCapture('../test/jeff720.y4m'); c.set(1,60); ok,raw=c.read()
live=cv2.imread('_test/window/live60.png')
def sharp(i): b=cv2.GaussianBlur(i,(0,0),2); return cv2.addWeighted(i,1.6,b,-0.6,0)
blur=cv2.resize(cv2.resize(raw,(1000,562),interpolation=cv2.INTER_AREA),(1280,720))
for k,img in {'raw':raw,'raw_resampled':blur,'live60':live,'live60_sharp':sharp(live)}.items():
    det=A.ZoomedDetector(A.make_landmarker()); n=0; seen=0
    for i in range(80):
        if i%30==0: det.person.feed(img)
        n+= det.detect(img,i*33+1) is not None; seen+= det.roi is not None
    print(k, n, 'roi', seen, flush=True)
