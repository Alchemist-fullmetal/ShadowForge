"""CPU raster diagnostic of actual engine skin palettes and mesh buffers; not browser capture."""
from pathlib import Path
import json,base64,subprocess,sys
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from numba import njit
ROOT=Path(__file__).resolve().parents[1]
def js(p):return json.loads(p.read_text().split('=',1)[1].strip().rstrip(';'))
def a(s,dt='<f4',n=3):return np.frombuffer(base64.b64decode(s),dt).reshape(-1,n)
@njit
def raster(xy,col,ind,img,depth):
 for i in range(0,len(ind),3):
  a,b,c=ind[i:i+3];ax,ay,az=xy[a];bx,by,bz=xy[b];cx,cy,cz=xy[c];den=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
  if abs(den)<1e-5:continue
  for y in range(max(0,int(min(ay,by,cy))),min(img.shape[0],int(max(ay,by,cy))+2)):
   for x in range(max(0,int(min(ax,bx,cx))),min(img.shape[1],int(max(ax,bx,cx))+2)):
    u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/den;v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/den;w=1-u-v
    if min(u,v,w)<0:continue
    z=u*az+v*bz+w*cz
    if z>=depth[y,x]:continue
    depth[y,x]=z
    for k in range(3):img[y,x,k]=min(255,max(0,u*col[a,k]+v*col[b,k]+w*col[c,k]))
def render(root,clip,phase,angle):
 command="""const {make,M}=require('./tests/harness'),R=require('./js/skeleton');const g=make({left:'phantom'}),f=g.f[0];f.clip=process.argv[1];f.phase=+process.argv[2];f.loop=false;f.fade=0;M.sample(f,g.data,0);console.log(JSON.stringify({palette:Array.from(R.palette(f)),grip:f.grip}));"""
 d=json.loads(subprocess.check_output(['node','-e',command,clip,str(phase)],cwd=root));m=np.array(d['palette']).reshape(-1,4,4).transpose(0,2,1);s=js(root/'assets/forged-sword.js');mesh=js(root/'assets/fighter-geometry.js')['phantom'];v=a(mesh['v']);n=a(mesh['n']);j=a(mesh['j'],'u1',4);w=a(mesh['w'],'<f4',4);w=w/np.maximum(w.sum(1,keepdims=True),1e-8);mat=m[j];v=(np.einsum('nkij,nj->nki',mat[...,:3,:3],v)+mat[...,:3,3]);v=(v*w[...,None]).sum(1);n=(np.einsum('nkij,nj->nki',mat[...,:3,:3],n)*w[...,None]).sum(1)
 sv=a(s['v']);sn=a(s['n']);b=m[s['joint']];sv=sv@b[:3,:3].T+b[:3,3];sn=sn@b[:3,:3].T
 r=np.radians(angle);right=np.array([np.sin(r),0,np.cos(r)]);dep=np.array([np.cos(r),0,-np.sin(r)]);center=np.array(d['grip']);W,H=720,440;sc=450
 def proj(p):q=p-center;return np.stack([W*.45+q@right*sc,H*.5-q[:,1]*sc,q@dep],1)
 def shade(n,base):n=n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-8);lit=np.maximum(0,n@np.array([-.5,.8,.25]));rim=(1-np.abs(n@dep))**2;return base*(.62+.55*lit[:,None])+rim[:,None]*22
 img=np.full((H,W,3),[49,46,43],np.uint8);depth=np.full((H,W),1e6);raster(proj(v),shade(n,np.tile([53,56,61],(len(v),1))),a(mesh['i'],'<u4',1).ravel(),img,depth);raster(proj(sv),shade(sn,a(s['c'],'u1')),a(s['i'],'<u2',1).ravel(),img,depth)
 return Image.fromarray(img)
if __name__=='__main__':
 old=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT
 # Same pose, same projection for the before/after pair; third shows a mid-slash frame.
 scenes=[(old,'guard',0,65,'BEFORE  /  blade in hand'),(ROOT,'guard',0,65,'AFTER  /  hilt in hand'),(ROOT,'slash',.54,65,'AFTER  /  slash pose')]
 canvas=Image.new('RGB',(1440,1015),'#1c1b19');draw=ImageDraw.Draw(canvas);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',23);small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',17)
 for i,(root,c,p,ang,label) in enumerate(scenes):
  x=(i%2)*720;y=(i//2)*500;draw.text((x+18,y+10),label,font=font,fill='#e6dcc7');canvas.paste(render(root,c,p,ang),(x,y+44))
 draw.text((740,550),'SHADOW FORGE / SHOGUN',font=font,fill='#e6dcc7');draw.text((740,605),'Actual skinned mesh, textured hilt, rebuilt blade.\nOblique diagnostic camera for grip inspection.\nNot a gameplay screenshot.',font=small,fill='#e6dcc7',spacing=10)
 canvas.save(ROOT/'evidence/sword-grip-preview.jpg',quality=94)
