"""Bake perspective-scaled grain, seams and stone facets into reusable ground planes."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
import random,math

out=Path(__file__).resolve().parents[1]/'assets'/'arenas'
w,h=1920,320
for index,(key,near,far) in enumerate([
    ('mere',(23,23,42),(86,74,109)),('yard',(29,32,30),(83,80,61)),
    ('rift',(20,22,32),(62,62,80)),('abbey',(93,106,120),(171,182,193))]):
    rng=np.random.default_rng(index+974); rand=random.Random(index+302)
    y,x=np.mgrid[0:h,0:w]
    def field(width,height):
        a=Image.fromarray(rng.integers(0,255,(height,width),dtype=np.uint8))
        return (np.asarray(a.resize((w,h),Image.Resampling.BICUBIC),dtype=float)-128)/128
    t=(y/(h-1))**.73
    base=np.array(far)[None,None,:]*(1-t[...,None])+np.array(near)[None,None,:]*t[...,None]
    noise=field(32,9)*5+field(260,42)*3+rng.normal(0,2,(h,w))
    if key=='mere': noise+=field(65,200)*7+np.sin(y*.8+field(15,50)*6)*3
    if key=='abbey': noise+=field(21,11)*12+field(190,75)*4
    im=Image.fromarray(np.uint8(np.clip(base+noise[...,None],0,255)));d=ImageDraw.Draw(im,'RGBA')
    if key in ['mere','yard']:
        cursor=0;row=0
        while cursor<h:
            height=max(5,int(7+cursor*.34));bottom=cursor+height
            d.line((0,cursor,w,cursor),fill=(12,13,19,190),width=max(1,height//18))
            d.line((0,cursor+2,w,cursor+2),fill=(210,195,174,55))
            width=int((190 if key=='mere' else 310)+cursor*.77)
            for xx in range(-width+(row%2)*width//2,w,width):
                end=xx+(xx-w/2)*height/1300
                d.line((xx,cursor,end,bottom),fill=(15,17,19,160),width=2)
                for dx in [8,width-8]:
                    d.ellipse((xx+dx,cursor+4,xx+dx+2,cursor+6),fill=(209,195,163,85))
                if key=='yard' and row%3==1:
                    for xx2 in range(xx+14,xx+width-10,15):
                        d.line((xx2,cursor+height*.3,xx2+5,cursor+height*.64),fill=(3,9,8,150),width=3)
            cursor=bottom;row+=1
    else:
        for j in range(950):
            yy=rand.random()**1.3*h;xx=rand.uniform(0,w);sz=rand.uniform(2,12)*(.35+yy/h)
            points=[(xx,yy),(xx+sz*2.5,yy-sz*.33),(xx+sz*4,yy+sz*.13),(xx+sz,yy+sz*.48)]
            d.polygon(points,fill=(20,26,39,rand.randint(12,68)))
            d.line(points[:2],fill=(221,229,241,rand.randint(20,75)))
    if key in ['abbey','rift']:
        # A broken transition joins the distant terrain to the independently moving fight plane.
        alpha=np.uint8(np.clip((y+field(90,4)*4)/17,0,1)*255)
        im.putalpha(Image.fromarray(alpha))
    im.save(out/(key+'-ground.webp'),quality=89)

