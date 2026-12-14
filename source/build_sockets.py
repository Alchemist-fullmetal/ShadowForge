"""Retarget the longsword grip onto the right wrist using the target's actual skin palette.
Supply the compact kit's Male_Ranger.gltf, or use the copy in source/rig-inputs.
"""
import sys,json,base64
from pathlib import Path
import numpy as np

root=Path(__file__).resolve().parents[1]
source=Path(sys.argv[1]) if len(sys.argv)>1 else root/'source'/'rig-inputs'/'Male_Ranger.gltf'
model=json.loads(source.read_text())
joint=next(i for i,n in enumerate(model['skins'][0]['joints']) if model['nodes'][n]['name']=='hand_r')
rig=json.loads((root/'source'/'rig-data.js').read_text().split('=',1)[1].strip().rstrip(';'))['phantom']
def rotation(clip):
    raw=np.frombuffer(base64.b64decode(clip['mat']),dtype='<f4')
    return raw.reshape(-1,65,4,4).transpose(0,1,3,2)[:,joint,:3,:3]
idle=rotation(rig['clips']['guard'])[0]
# Fit one neutral grip in target bind space, then animate exclusively from its wrist transform.
desired=np.array([.13,.83,.54]);desired/=np.linalg.norm(desired)
axis=np.linalg.solve(idle,desired)
result={}
for name,clip in rig['clips'].items():
    dirs=rotation(clip)@axis
    dirs/=np.linalg.norm(dirs,axis=1,keepdims=True)
    result[name]=base64.b64encode(dirs.astype('<f4').tobytes()).decode()
(root/'assets'/'sockets.js').write_text('globalThis.SWORD_SOCKETS='+json.dumps(result,separators=(',',':'))+';\n')

