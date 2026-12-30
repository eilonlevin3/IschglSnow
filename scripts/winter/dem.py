import math, urllib.request, io, numpy as np
from PIL import Image
Z=13
W,S,E,N=10.08,46.86,10.44,47.10
def tx(lon,z): return (lon+180)/360*2**z
def ty(lat,z): r=math.radians(lat); return (1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*2**z
x0,x1=int(tx(W,Z)),int(tx(E,Z));y0,y1=int(ty(N,Z)),int(ty(S,Z))
M=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
for x in range(x0,x1+1):
  for y in range(y0,y1+1):
    u=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'
    im=np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'ski-map-pwa/1.0'})).read())).convert('RGB')).astype(np.float32)
    M[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=im[...,0]*256+im[...,1]+im[...,2]/256-32768
np.save('dem.npy',M);open('dem_origin.txt','w').write(f'{Z} {x0} {y0}');print(M.shape,M.min(),M.max())
