"""Rebuild the sword using measured GLB landmarks and the rig's closed right hand.
The sword's local +Y points to the pommel, NOT the blade. The source grip
is calibrated in the animated Sword_Idle fist, then mapped into bind space.
Run standalone from any directory (numpy/Pillow). Runtime has no dependencies.
"""
from pathlib import Path
import base64, json, struct
from io import BytesIO
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]

def read_js(path):return json.loads(path.read_text().split('=',1)[1].strip().rstrip(';'))
def raw(s):return np.frombuffer(base64.b64decode(s),'<f4')
def pack(x,dt='<f4'):return base64.b64encode(np.ascontiguousarray(x,dtype=dt).tobytes()).decode()
def unit(x):return x/np.linalg.norm(x)
def access(j,b,i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']]);c={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
 return np.ndarray((a['count'],c),dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',c*dt.itemsize),dt.itemsize)).copy()
def build():
 g=json.loads((ROOT/'source/rig-inputs/Male_Ranger.gltf').read_text());names=[g['nodes'][n]['name'] for n in g['skins'][0]['joints']]
 tracks=read_js(ROOT/'assets/joint-tracks.js')['phantom'];inv=raw(tracks['inv']).reshape(-1,4,4).transpose(0,2,1);bind=np.linalg.inv(inv)
 rig=read_js(ROOT/'source/rig-data.js')['phantom'];skin=raw(rig['clips']['guard']['mat']).reshape(-1,65,4,4).transpose(0,1,3,2)[0];world=skin@bind
 palm=names.index('hand_r');wrist=world[palm];p=lambda name:world[names.index(name),:3,3]
 # Center each curled finger between the proximal knuckle and distal phalanx.
 # Thumb/index side is the blade end; pinky side is the pommel end.
 centers=np.array([(p(n+'_01_r')+p(n+'_03_r'))*.5 for n in ['index','middle','ring','pinky']]);aim=unit(centers[0]-centers[-1]);center=centers.mean(0)
 # Slight palmward offset seats the grip inside the curled fingers, not on their surface.
 center+=unit(p('hand_r')-center)*.008
 # Transform measured pose back into the exact mesh bind coordinate system.
 unskin=np.linalg.inv(skin[palm]);org=(unskin@np.r_[center,1])[:3];fwd=unit(unskin[:3,:3]@aim)
 # Source x is blade width; maintain a proper rotation (no reflected winding).
 # Orient the broad face of the blade along the palm's long axis.
 palmLong=unit(unskin[:3,:3]@(centers.mean(0)-p('hand_r')));side=unit(palmLong-fwd*np.dot(palmLong,fwd));up=-fwd;normal=np.cross(side,up);basis=np.stack((side,up,normal))
 blob=(ROOT/'source/rig-inputs/short-crossguard-sword.glb').read_bytes();n=struct.unpack_from('<I',blob,12)[0];j=json.loads(blob[20:20+n]);b=blob[28+n:];pr=j['meshes'][0]['primitives'][0];attrs=pr['attributes'];v,norm,uv=(access(j,b,attrs[k]) for k in ['POSITION','NORMAL','TEXCOORD_0'])
 grip=.716;guard=.590;tip=float(v[:,1].min());pommel=float(v[:,1].max());scale=(110/174)/(grip-tip)
 # The measured narrow wrapped shaft occupies .638-.765; guard is .552-.638.
 assert v[:,1].min()<guard<.638<grip<.765<pommel
 assert np.linalg.det(basis)>.999
 img=j['images'][j['textures'][j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']]['source']];buf=j['bufferViews'][img['bufferView']];tex=np.asarray(Image.open(BytesIO(b[buf['byteOffset']:buf['byteOffset']+buf['byteLength']])).convert('RGB'));h,w=tex.shape[:2];cols=tex[np.clip((uv[:,1]*h).astype(int),0,h-1),np.clip((uv[:,0]*w).astype(int),0,w-1)]
 # The source is a single mesh containing both an unsheathed sword and a loose
 # scabbard. They overlap near y=.4 and are fused in part of the scan topology.
 # Keep the genuine textured grip, pommel and crossguard; reconstruct the blade
 # below the guard from the measured straight-blade section, excluding the sheath.
 centerX=.043;centerZ=-.003
 triangles=access(j,b,pr['indices']).reshape(-1,3)
 # The guard's minimum y is .546; the entire scabbard ends below .425.
 keep=triangles[np.all(v[triangles,1]>=.546,axis=1)]
 used,indices=np.unique(keep,return_inverse=True)
 # Closed, beveled steel cross section with a narrow central ridge and edge flats.
 profile=[(.552,.033,.011),(.48,.032,.0105),(.34,.031,.010),(.19,.029,.0085),(.075,.021,.006),(.012,.006,.002),(0.,.00035,.00035)]
 bladeV=[];bladeN=[];bladeC=[];bladeI=[]
 steel=np.array([[143,149,154],[185,190,192],[116,124,133],[210,214,214],[142,149,156],[187,192,193],[121,128,137],[209,213,215]],dtype=float)
 def section(y,width,thick):
  return np.array([[centerX+x*width,y,centerZ+z*thick] for x,z in [(-1,0),(-.65,.55),(0,1),(.65,.55),(1,0),(.65,-.55),(0,-1),(-.65,-.55)]])
 def face(a,b,c,d,col):
  start=len(bladeV);n=unit(np.cross(b-a,c-a));bladeV.extend([a,b,c,d]);bladeN.extend([n]*4);bladeC.extend([col]*4);bladeI.extend([start,start+1,start+2,start,start+2,start+3])
 for upper,lower in zip(profile,profile[1:]):
  A=section(*upper);B=section(*lower)
  for k in range(8):
   t=(k+1)%8;face(A[k],A[t],B[t],B[k],steel[k])
 # Tip and root caps are inside the guard / submillimetre tip, respectively.
 for prf,reverse in [(profile[0],False),(profile[-1],True)]:
  ring=section(*prf);mid=np.array([centerX,prf[0],centerZ]);
  for k in range(8):
   a,b=ring[k],ring[(k+1)%8];a,b=(b,a) if reverse else (a,b);start=len(bladeV);bladeV.extend([mid,a,b]);bladeN.extend([[0,-1 if reverse else 1,0]]*3);bladeC.extend([[158,165,171]]*3);bladeI.extend([start,start+1,start+2])
 newI=np.concatenate([indices.ravel(),np.asarray(bladeI)+len(used)])
 v=np.concatenate([v[used],np.asarray(bladeV)]);norm=np.concatenate([norm[used],np.asarray(bladeN)]);cols=np.concatenate([cols[used],np.asarray(bladeC)])
 # Grip reference rotations for every finger, so open-hand locomotion/reaction clips
 # cannot release the attached sword. Preserve their original bone translations.
 fingerIds=[i for i,n in enumerate(names) if n.endswith('_r') and any(n.startswith(k) for k in ['index_','middle_','ring_','pinky_','thumb_'])]
 ref=raw(tracks['clips']['guard']).reshape(-1,65,7)[0]
 data={'joint':palm,'origin':org.tolist(),'axis':fwd.tolist(),'length':(grip-tip)*scale,'guardDistance':(grip-guard)*scale,'pommelDistance':(pommel-grip)*scale,'bladeStartDistance':(grip-.552)*scale,'guardHalfWidth':.118*scale,'bladeHalfWidth':.033*scale,'side':side.tolist(),'fingerIds':fingerIds,'fingerRotations':ref[fingerIds,:4].tolist(),'sourceLandmarks':{'tipY':tip,'guardY':guard,'gripY':grip,'pommelY':pommel,'scale':scale,'centerX':centerX,'centerZ':centerZ,'scabbardRemoved':True},'v':pack(((v-[centerX,grip,centerZ])@basis)*scale+org),'n':pack(norm@basis),'c':pack(cols,'u1'),'i':pack(newI,'<u2'),'count':len(newI)}
 (ROOT/'assets/forged-sword.js').write_text('globalThis.FORGED_SWORD='+json.dumps(data,separators=(',',':'))+';\n');print('Sword grip fitted:', {k:data[k] for k in ['joint','origin','axis','length','guardDistance','pommelDistance','sourceLandmarks']})
if __name__=='__main__':build()
