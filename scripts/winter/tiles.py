import numpy as np, os, shutil
from PIL import Image
Z,X0,Y0,X1,Y1=map(int,open('out_origin.txt').read().split())
im=Image.open('winter_z14_rgba.png')
out='C:/Repos/Ischgl/tiles/winter'
shutil.rmtree(out,ignore_errors=True)
n=0;tot=0
img=im;ox,oy=X0,Y0
for z in range(Z,9,-1):
    w,h=img.size
    for ty in range(oy//256,(oy+h-1)//256+1):
        for tx in range(ox//256,(ox+w-1)//256+1):
            t=Image.new('RGBA',(256,256),(0,0,0,0))
            t.paste(img.crop((tx*256-ox,ty*256-oy,tx*256-ox+256,ty*256-oy+256)),(0,0))
            a=np.asarray(t)[...,3]
            if a.max()==0: continue
            os.makedirs(f'{out}/{z}/{tx}',exist_ok=True)
            p=f'{out}/{z}/{tx}/{ty}.webp'
            t.save(p,'WEBP',quality=78,method=6)
            n+=1;tot+=os.path.getsize(p)
    # next zoom
    nx0=ox//2; ny0=oy//2
    if ox%2 or oy%2:
        pad=Image.new('RGBA',(w+ox%2,h+oy%2),(0,0,0,0));pad.paste(img,(ox%2,oy%2));img=pad;ox-=ox%2;oy-=oy%2;w,h=img.size
    img=img.resize(((w+1)//2,(h+1)//2),Image.LANCZOS);ox,oy=ox//2,oy//2
print(n,'tiles',round(tot/1e6,1),'MB')
