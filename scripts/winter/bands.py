import tifffile, numpy as np, urllib.request, io, sys
class RangeFile(io.RawIOBase):
    def __init__(s,url,size): s.url=url;s.size=size;s.pos=0;s.cache={};s.B=1<<20
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.pos
    def seek(s,o,w=0):
        s.pos=o if w==0 else s.pos+o if w==1 else s.size+o; return s.pos
    def block(s,i):
        if i not in s.cache:
            a=i*s.B;b=min(s.size,a+s.B)-1
            r=urllib.request.Request(s.url,headers={'Range':f'bytes={a}-{b}','User-Agent':'ski-map-pwa/1.0'})
            s.cache[i]=urllib.request.urlopen(r).read()
        return s.cache[i]
    def read(s,n=-1):
        if n<0: n=s.size-s.pos
        n=max(0,min(n,s.size-s.pos));out=bytearray()
        while len(out)<n:
            i=(s.pos)//s.B;o=s.pos-i*s.B;b=s.block(i)[o:o+n-len(out)];out+=b;s.pos+=len(b)
        return bytes(out)
    def readinto(s,buf):
        d=s.read(len(buf));buf[:len(d)]=d;return len(d)
base='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/32/T/NT/2025/3/S2C_32TNT_20250306_0_L2A/'
c0,r0=8192,8270;c1,r1=10980,10980
out=[]
for b in ('B04','B03','B02'):
    u=base+b+'.tif'
    size=int(urllib.request.urlopen(urllib.request.Request(u,method='HEAD',headers={'User-Agent':'ski-map-pwa/1.0'})).headers['Content-Length'])
    f=RangeFile(u,size)
    t=tifffile.TiffFile(io.BufferedReader(f,buffer_size=1<<16))
    p=t.pages[0];print(b,p.shape,p.dtype,p.tilewidth,p.compression,p.predictor)
    tw=p.tilewidth;th=p.tilelength;nx=(p.shape[1]+tw-1)//tw
    full=np.zeros((r1-r0,c1-c0),np.uint16)
    fh=t.filehandle
    for ty in range(r0//th,(r1-1)//th+1):
        for tx in range(c0//tw,(c1-1)//tw+1):
            k=ty*nx+tx
            off,cnt=p.dataoffsets[k],p.databytecounts[k]
            fh.seek(off);data=fh.read(cnt)
            seg,_,_=p.decode(data,k)[0:3] if False else (None,None,None)
            arr=p.decode(data,k)[0]
            arr=np.asarray(arr).reshape(th,tw)
            ya,xa=ty*th,tx*tw
            sy0,sy1=max(r0,ya),min(r1,ya+th);sx0,sx1=max(c0,xa),min(c1,xa+tw)
            full[sy0-r0:sy1-r0,sx0-c0:sx1-c0]=arr[sy0-ya:sy1-ya,sx0-xa:sx1-xa]
    print(b,full.min(),np.percentile(full,[1,50,99]),full.max(), 'MB fetched',len(f.cache))
    out.append(full)
np.save('rgb16.npy',np.stack(out,-1))
