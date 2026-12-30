import math, numpy as np, sys
from pyproj import Transformer
from scipy.ndimage import map_coordinates, gaussian_filter
from PIL import Image
Z=14; W,S,E,N=10.08,46.86,10.44,47.10
def gx(lon,z): return (lon+180)/360*2**z*256
def gy(lat,z): r=math.radians(lat); return (1-math.log(math.tan(r)+1/math.cos(r))/math.pi)/2*2**z*256
X0,X1=int(gx(W,Z)),int(gx(E,Z));Y0,Y1=int(gy(N,Z)),int(gy(S,Z))
open('out_origin.txt','w').write(f'{Z} {X0} {Y0} {X1} {Y1}')
xs=np.arange(X0,X1)+0.5; ys=np.arange(Y0,Y1)+0.5
lon=xs/(2**Z*256)*360-180
lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*ys/(2**Z*256)))))
LON,LAT=np.meshgrid(lon,lat)
tr=Transformer.from_crs(4326,32632,always_xy=True)
ux,uy=tr.transform(LON,LAT)
c0,r0=8192,8270
col=(ux-499980)/10-0.5-c0; row=(5300040-uy)/10-0.5-r0
rgb=np.load('rgb16.npy').astype(np.float32)
refl=np.clip((rgb-1000)/10000,0,2)
img=np.stack([map_coordinates(refl[...,i],[row,col],order=1,mode='nearest') for i in range(3)],-1)
valid=map_coordinates((rgb[...,0]>0).astype(np.float32),[row,col],order=0,mode='constant',cval=0)>0
# DEM in z13 grid -> output grid
dz,dx0,dy0=map(int,open('dem_origin.txt').read().split())
dem=np.load('dem.npy')
from scipy.ndimage import median_filter
bad=(dem<900)|(dem>3450); dem=np.where(bad,median_filter(dem,7),dem)
f=2**(Z-dz)
D=map_coordinates(dem,[(np.arange(Y0,Y1)[:,None]+0.5)/f-dy0*256-0.5+0*LON,(np.arange(X0,X1)[None,:]+0.5)/f-dx0*256-0.5+0*LAT],order=3,mode='nearest')
D=gaussian_filter(D,1.0)
px=156543.034/2**Z*math.cos(math.radians(46.97))
gy_,gx_=np.gradient(D,px)
slope=np.arctan(np.hypot(gx_,gy_))
aspect=np.arctan2(-gx_, gy_)  # direction of downslope? use standard formula below
def shade(az,alt):
    az=math.radians(az);alt=math.radians(alt)
    # surface normal from gradients (x east, y south in array coords)
    nx=-gx_; ny=gy_; nz=np.ones_like(D)
    n=np.sqrt(nx**2+ny**2+nz**2)
    lx=math.sin(az)*math.cos(alt); ly=math.cos(az)*math.cos(alt); lz=math.sin(alt)
    return np.clip((nx*lx+ny*ly+nz*lz)/n,0,1)
AZ=float(sys.argv[1]) if len(sys.argv)>1 else 160.3
hs=0.35*shade(AZ,35)+0.65*shade(315,45)
flat=math.sin(math.radians(35))*0.35+math.sin(math.radians(45))*0.65
k=float(sys.argv[2]) if len(sys.argv)>2 else 0.55
G=float(sys.argv[3]) if len(sys.argv)>3 else 0.5
mult=np.clip(1+k*(hs/flat-1),0.35,1.4)
# tone curve
v=np.clip(img/1.1,0,1)**G
v=v*mult[...,None]
# slight saturation/cool tint keep
out=(np.clip(v,0,1)*255).astype(np.uint8)
out[~valid]=0
alpha=np.where(valid,255,0).astype(np.uint8)
Image.fromarray(np.dstack([out,alpha])).save('winter_z14_rgba.png')
Image.fromarray(out).save('winter_z14.png')
Image.fromarray(out).save('winter_z14.jpg',quality=82)
print(out.shape, valid.mean())
