"""Illustrative design composite, not a runtime screenshot. Uses shipped portraits and old arena capture."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import math
R=Path(__file__).resolve().parents[1]; W,H=1280,800
base=Image.open(R/'evidence-baseline/arena-mere.jpg').convert('RGB').resize((W,H)).convert('RGBA')
ser='/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'; sans='/usr/share/fonts/truetype/lato/Lato-Bold.ttf'; reg='/usr/share/fonts/truetype/lato/Lato-Regular.ttf'
def font(n,f=sans):return ImageFont.truetype(f,n)
def text(d,p,t,n=12,col='#f8f3ed',f=sans,anchor=None):d.text(p,t,font=font(n,f),fill=col,anchor=anchor)
def grad(size,colors):
 im=Image.new('RGBA',size);d=ImageDraw.Draw(im);cs=[tuple(bytes.fromhex(c.lstrip('#'))) for c in colors]
 for y in range(size[1]):
  t=y/max(1,size[1]-1)*(len(cs)-1);j=min(int(t),len(cs)-2);u=t-j;c=tuple(round(a*(1-u)+b*u) for a,b in zip(cs[j],cs[j+1]));d.line((0,y,size[0],y),fill=c+(255,))
 return im
def poly_layer(im,box,pts,colors):
 x,y,w,h=box; mask=Image.new('L',(w,h));ImageDraw.Draw(mask).polygon(pts,fill=255);im.paste(grad((w,h),colors),(x,y),mask)
def bar(im,x,y,w,h,val,col,label,reverse=False,health=False):
 pts=[(0,0),(w-12,0),(w-1,h//2),(w-12,h-1),(0,h-1),(5,h//2)] if not reverse else [(12,0),(w-1,0),(w-6,h//2),(w-1,h-1),(12,h-1),(0,h//2)]
 poly_layer(im,(x,y,w,h),pts,['b99a61','83704f','42382a']); iw,ih=w-6,h-6
 track=Image.new('RGBA',(iw,ih),'#1e1b16');n=int(iw*val/100)
 if health and val<100:
  q=min(iw,n+int(iw*.09));track.paste(grad((q,ih),['eee9d7','c8aa8f']),(iw-q if reverse else 0,0))
 if n:track.paste(grad((n,ih),col),(iw-n if reverse else 0,0))
 td=ImageDraw.Draw(track);segments=10 if health else 4
 for j in range(1,segments):td.line((int(iw*j/segments),0,int(iw*j/segments),ih),fill='#2d2a25',width=1 if health else 2)
 mask=Image.new('L',(iw,ih));ImageDraw.Draw(mask).polygon([(max(0,min(iw-1,a-3)),max(0,min(ih-1,b-3))) for a,b in pts],fill=255);im.paste(track,(x+3,y+3),mask)
 d=ImageDraw.Draw(im);text(d,(x+(w-13 if reverse else 13),y+h//2),label,10 if health else 9,anchor='rm' if reverse else 'lm');text(d,(x+(12 if reverse else w-12),y+h//2),str(val),23 if health else 13,anchor='lm' if reverse else 'rm')
# replace old HUD areas with translucent staged shading; old text fully covered
shade=Image.new('RGBA',(W,H));d=ImageDraw.Draw(shade)
for y in range(200):d.line((0,y,W,y),fill=(22,21,18,255 if y<106 else int(235*(200-y)/94)))
for y in range(710,H):d.line((0,y,W,y),fill=(22,21,18,min(255,int(255*(y-710)/52))))
base=Image.alpha_composite(base,shade);d=ImageDraw.Draw(base)
for reverse,fighter,name,style,health,vals,c in [(False,'titan','TITAN','PLAYER / IRON FIST',86,[72,54,28],'#c8ac8e'),(True,'phantom','PHANTOM','CPU / LONGSWORD',64,[46,81,76],'#abc3cc')]:
 x=32 if not reverse else 1156;y=25;pw=92;ph=125;pts=[(46,0),(91,20),(91,94),(46,124),(0,94),(0,20)]
 poly_layer(base,(x,y,pw,ph),pts,['d0bb8d','9a815c','52473a']);poly_layer(base,(x+3,y+3,pw-6,ph-6),[(43,0),(85,18),(85,89),(43,118),(0,89),(0,18)],['565047','1c1a16']); portrait=Image.open(R/f'assets/ui/{fighter}-portrait.png').convert('RGBA');portrait.thumbnail((74,104));base.alpha_composite(portrait,(x+(pw-portrait.width)//2,y+8));d=ImageDraw.Draw(base);d.polygon([(x+46,y+106),(x+51,y+111),(x+46,y+116),(x+41,y+111)],fill=c)
 bx=137 if not reverse else 758;bw=385;text(d,(bx if not reverse else bx+bw,34),name,30,f=ser,anchor='la' if not reverse else 'ra');text(d,(bx if not reverse else bx+bw,66),style,9,'#e6dcc7',anchor='la' if not reverse else 'ra');bar(base,bx,84,bw,43,health,['c17a6a','ae5448','9d4038','63302c'],'VITALITY',reverse,True)
 for j,(v,cset,l) in enumerate(zip(vals,[['adb79a','748168','414e3c','5f7054'],['c1ccd0','758a99','414f5b','5e7485'],['d5c39a','b99a61','795b38','a18350']],['STA','EN','GUARD'])):bar(base,bx+j*130,132,125,29,v,cset,l,reverse)
 d=ImageDraw.Draw(base);text(d,(bx if not reverse else bx+bw,174),'EMPOWERED' if not reverse else 'EXPOSED GUARD',11,'#d5c39a' if not reverse else '#decbad',anchor='la' if not reverse else 'ra')
 for j in range(2):
  a=bx+bw-10-j*19 if not reverse else bx+10+j*19;d.polygon([(a,35),(a+6,41),(a,47),(a-6,41)],fill='#e0cfb4' if j==0 else '#24211d',outline='#b99a61')
poly_layer(base,(576,15,128,144),[(64,0),(127,27),(127,108),(64,143),(0,108),(0,27)],['d0bb8d','52473a','9a815c']);poly_layer(base,(579,18,122,138),[(61,0),(121,26),(121,104),(61,137),(0,104),(0,26)],['453f36','1f1b16']);d=ImageDraw.Draw(base);text(d,(640,43),'ROUND II',11,'#e6dcc7',anchor='mm');text(d,(640,89),'78',60,'#e6dac3',ser,anchor='mm');text(d,(640,132),'VESPER MERE',9,'#e6dcc7',anchor='mm')
# key strip
keys=[('A/D','MOVE'),('W','JUMP'),('←/→','ATTACK'),('↑','HEAVY'),('↓','KICK'),('SHIFT','GUARD'),('SPACE','EVADE'),('F','POWER')];d.rounded_rectangle((184,722,1096,763),5,fill='#201d18',outline='#83704f');x=196
for k,l in keys:
 kw=max(27,int(d.textlength(k,font=font(11)))+13);d.rounded_rectangle((x,731,x+kw,754),3,fill='#47423b',outline='#9a815c');text(d,(x+kw/2,743),k,11,anchor='mm');text(d,(x+kw+6,743),l,10,'#e6dcc7',anchor='lm');x+=kw+int(d.textlength(l,font=font(10)))+22
text(d,(32,783),'SHADOW FORGE V / SHOGUN',10,'#d5c39a');text(d,(1248,783),'DESIGN COMPOSITE · NOT LIVE GAMEPLAY',10,'#e6dcc7',anchor='ra')
base.convert('RGB').save(R/'evidence/shogun-hud-concept.jpg',quality=94)
