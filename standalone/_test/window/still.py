import sys, time, cv2
sys.argv=['x']; import airbender_cam as A
img=cv2.imread(sys.path[0]+'/out2.png') if False else cv2.imread('_test/window/live100.png')
det=A.ZoomedDetector(A.make_landmarker()); n=0
for i in range(120):
    if i%30==0: det.person.feed(img)
    l=det.detect(img, i*33+1); n+= l is not None
    time.sleep(0.03)
print('found', n, 'of 120; roi', det.roi, 'hits', det.hits)
