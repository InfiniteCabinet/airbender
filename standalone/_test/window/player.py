import sys, cv2, time
cap = cv2.VideoCapture(sys.argv[1]); t='Zoom Meeting'
cv2.namedWindow(t, cv2.WINDOW_AUTOSIZE)
end=time.time()+float(sys.argv[2])
while time.time()<end:
    ok,f=cap.read()
    if not ok: cap.set(cv2.CAP_PROP_POS_FRAMES,0); continue
    h,w=f.shape[:2]; pad=cv2.copyMakeBorder(f,60,90,120,120,cv2.BORDER_CONSTANT,value=(26,26,26))
    cv2.imshow(t,pad); cv2.waitKey(33)
