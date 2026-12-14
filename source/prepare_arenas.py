"""Prepare the four compact-kit landscape plates. Run with the kit directory as argument."""
from pathlib import Path
from PIL import Image
import shutil
import sys

root=Path(__file__).resolve().parents[1]
src=Path(sys.argv[1]) if len(sys.argv)>1 else root/'source'/'arena-originals'
src=src/'03-new-arena-references' if (src/'03-new-arena-references').is_dir() else src
for i,(p,key) in enumerate(zip(sorted(src.glob('*.png')),['mere','yard','rift','abbey'])):
    target=root/'source'/'arena-originals'/p.name
    target.parent.mkdir(exist_ok=True)
    if p.resolve()!=target.resolve(): shutil.copyfile(p,target)
    im=Image.open(p).convert('RGB')
    if key=='mere': im=im.crop((1,82,1199,592))
    im.save(root/'assets'/'arenas'/f'{key}.webp',quality=94,method=6)

