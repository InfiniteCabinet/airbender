import cv2,numpy as np,glob,sys
d=sys.argv[1]; fs=sorted(glob.glob(d+'/*.png'))
ims=[cv2.resize(cv2.imread(f)[40:680,200:1080],(550,400)) for f in fs]
for i,f in zip(ims,fs): cv2.putText(i,f.split('\\')[-1],(10,390),0,0.7,(0,255,255),2)
while len(ims)%3: ims.append(np.zeros_like(ims[0]))
cv2.imwrite(sys.argv[2],np.vstack([np.hstack(ims[i:i+3]) for i in range(0,len(ims),3)]))
