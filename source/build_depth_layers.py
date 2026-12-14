"""Derive parallax layers from the existing arena plates. Requires Pillow, numpy, opencv-python."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import cv2, numpy as np
root = Path(__file__).resolve().parents[1] / 'assets' / 'arenas'
polys = {'mere': [[(111, 0), (220, 0), (206, 17), (175, 39), (162, 65), (168, 91), (181, 120), (184, 144), (163, 157), (133, 154), (121, 133), (112, 105), (118, 82), (127, 59), (124, 40)], [(304, 0), (480, 0), (480, 29), (454, 45), (448, 74), (441, 99), (447, 132), (459, 143), (446, 156), (414, 155), (397, 138), (395, 111), (391, 81), (367, 73), (341, 65), (320, 48), (309, 22)]], 'yard': [[(0, 24), (480, 21), (480, 82), (0, 88)], [(109, 80), (121, 80), (119, 208), (108, 208)], [(223, 78), (235, 78), (236, 213), (226, 213)], [(334, 73), (346, 73), (349, 212), (337, 212)], [(427, 70), (439, 70), (440, 215), (430, 215)]], 'rift': [[(0, 36), (51, 19), (99, 17), (132, 30), (171, 48), (202, 76), (225, 99), (224, 108), (212, 99), (189, 81), (150, 62), (122, 53), (90, 51), (57, 62), (37, 79), (24, 112), (18, 145), (40, 167), (57, 179), (42, 191), (0, 195)], [(400, 44), (420, 57), (442, 66), (480, 78), (480, 139), (460, 112), (436, 91), (410, 86), (394, 93), (386, 92), (411, 72)]], 'abbey': [[(267, 42), (310, 20), (353, 36), (383, 57), (395, 81), (394, 122), (408, 156), (397, 181), (340, 184), (322, 176), (302, 187), (245, 186), (222, 176), (238, 132), (242, 97), (254, 81)]]}
for key, shapes in polys.items():
    im = Image.open(root / f'{key}.webp').convert('RGB')
    w,h=im.size
    mask=Image.new('L',im.size,0); d=ImageDraw.Draw(mask)
    for poly in shapes:
        d.polygon([(round(x*w/480),round(y*h/220)) for x,y in poly],fill=255)
    ar=np.array(im); lum=cv2.cvtColor(ar,cv2.COLOR_RGB2GRAY); ma=np.array(mask)
    if key in ('mere','rift'):
        thresh=100 if key=='mere' else 65
        ma=(ma.astype(float)*np.clip((thresh+20-lum.astype(float))/30,0,1)).astype('uint8')
    if key=='abbey':
        ma=(ma.astype(float)*np.clip((140-lum.astype(float))/45,0,1)).astype('uint8')
    fg=im.convert('RGBA');fg.putalpha(Image.fromarray(ma).filter(ImageFilter.GaussianBlur(.8)))
    fg.save(root/f'{key}-depth.webp',quality=93)
    small=cv2.resize(ar,(max(1,w//3),max(1,h//3)),interpolation=cv2.INTER_AREA)
    mm=cv2.resize((ma>32).astype('uint8')*255,(small.shape[1],small.shape[0]))
    mm=cv2.dilate(mm,np.ones((3,3),np.uint8))
    filled=cv2.resize(cv2.inpaint(small,mm,4,cv2.INPAINT_TELEA),(w,h),interpolation=cv2.INTER_CUBIC)
    alpha=cv2.GaussianBlur((ma>32).astype('float32'),(7,7),1.3)[...,None]
    far=np.uint8(np.clip(ar*(1-alpha)+filled*alpha,0,255))
    Image.fromarray(far).save(root/f'{key}-far.webp',quality=92)
