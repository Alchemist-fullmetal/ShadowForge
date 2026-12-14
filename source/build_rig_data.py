"""Rebuild rig and animation data from the CC0 glTF/GLB inputs + procedural motion synthesis.
Usage: python build_rig_data.py source/rig-inputs source/rig-data.js
Developer dependencies: numpy. Runtime requires none.
"""
import sys, pathlib, struct, json, base64, math
import numpy as np
from rotation import multiply, euler_xyz, matrix
root=pathlib.Path(sys.argv[1])
output=pathlib.Path(sys.argv[2])
fps=30
def read_out(suffix):
 return (root/pathlib.Path(suffix).name).read_bytes()

def glb_read(raw):
 l=struct.unpack_from('<I',raw,12)[0]; return json.loads(raw[20:20+l]),raw[28+l:]

def acc(j,raw,i):
 a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]
 dt={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
 k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
 offset=v.get('byteOffset',0)+a.get('byteOffset',0)
 d=np.dtype(dt); x=np.ndarray((a['count'],k),dtype=d,buffer=raw,offset=offset,strides=(v.get('byteStride',k*d.itemsize),d.itemsize)).copy()
 if a.get('normalized'): x=x.astype('f4')/np.iinfo(d).max
 return x

def rest(j):
 return np.array([n.get('translation',[0,0,0]) for n in j['nodes']]),np.array([n.get('rotation',[0,0,0,1]) for n in j['nodes']]),np.array([n.get('scale',[1,1,1]) for n in j['nodes']])

def hierarchy(j):
 parent={c:i for i,n in enumerate(j['nodes']) for c in n.get('children',[])}
 order=[]
 def visit(i):
  order.append(i)
  for c in j['nodes'][i].get('children',[]):visit(c)
 for i in range(len(j['nodes'])):
  if i not in parent:visit(i)
 return parent,order

def world(j,t,q,s):
 # t,q,s can have frame dimension
 rot=matrix(q)
 m=np.zeros(t.shape[:-1]+(4,4),dtype='f4');m[...,:3,:3]=rot*s[...,None,:];m[...,:3,3]=t;m[...,3,3]=1
 par,order=hierarchy(j)
 for i in order:
  if i in par:m[...,i,:,:]=m[...,par[i],:,:]@m[...,i,:,:]
 return m

def rot_axis(axis, angle_deg):
 a = np.asarray(axis, dtype='f4')
 a = a / (np.linalg.norm(a) + 1e-8)
 rad = np.deg2rad(angle_deg)
 c = np.cos(rad); s = np.sin(rad); v = 1.0 - c
 x, y, z = a
 return np.stack([
  np.stack([x*x*v+c,   x*y*v-z*s, x*z*v+y*s], -1),
  np.stack([y*x*v+z*s, y*y*v+c,   y*z*v-x*s], -1),
  np.stack([z*x*v-y*s, z*y*v+x*s, z*z*v+c  ], -1),
 ], -2).astype('f4')

def smooth_curve(u, knots):
 """Evaluate piecewise smoothstepped keyframes [(phase, value), ...]."""
 ks = [k[0] for k in knots]; vs = [k[1] for k in knots]
 u = np.clip(u, ks[0], ks[-1])
 out = np.zeros_like(u, dtype='f4')
 for idx in range(len(ks) - 1):
  k0, k1 = ks[idx], ks[idx+1]
  v0, v1 = vs[idx], vs[idx+1]
  m = (u >= k0) & (u <= k1 if idx == len(ks) - 2 else u < k1)
  if k1 > k0:
   t = np.clip((u[m] - k0) / (k1 - k0), 0.0, 1.0)
   t = t * t * (3.0 - 2.0 * t)
  else:
   t = 0.0
  out[m] = v0 + (v1 - v0) * t
 return out

def subtree_nodes(j, start_idx):
 kids = [start_idx]
 out = []
 while kids:
  cur = kids.pop(0)
  out.append(cur)
  kids.extend(j['nodes'][cur].get('children', []))
 return out

def apply_world_rot(j, w, bone, axis, angles_deg):
 idx = next(i for i, n in enumerate(j['nodes']) if n['name'] == bone)
 sub = subtree_nodes(j, idx)
 ang = np.broadcast_to(np.asarray(angles_deg, dtype='f4'), (len(w),))
 R = rot_axis(axis, ang) # (F, 3, 3)
 pivot = w[:, idx, :3, 3].copy() # (F, 3)
 for d in sub:
  w[:, d, :3, :3] = np.einsum('fij,fjk->fik', R, w[:, d, :3, :3])
  rel = w[:, d, :3, 3] - pivot
  w[:, d, :3, 3] = pivot + np.einsum('fij,fj->fi', R, rel)

def apply_world_shift(j, w, bone, delta_xyz):
 idx = next(i for i, n in enumerate(j['nodes']) if n['name'] == bone)
 for d in subtree_nodes(j, idx):
  w[:, d, :3, 3] += delta_xyz

def procedural_clip(base_clip_name, duration, modifiers_fn):
 j, w_base, wr, _ = source_clip(base_clip_name)
 nframes = max(2, math.ceil(duration * fps) + 1)
 # Replicate neutral initial frame of CC0 Idle/Guard clip as clean base posture
 w = np.repeat(w_base[0:1], nframes, axis=0).copy()
 u = np.linspace(0.0, 1.0, nframes, dtype='f4')
 modifiers_fn(j, w, u)
 return j, w, wr, duration

def basemodel(gender):
 path=root/('Superhero_'+gender+'_FullBody.gltf')
 return json.loads(path.read_text()),path.with_suffix('.bin').read_bytes()

def quat_interp(times,vals,ts):
 # normalize linear with hemisphere, valid for high frequency keyframes
 i=np.clip(np.searchsorted(times,ts,side='right')-1,0,len(times)-1);k=np.minimum(i+1,len(times)-1)
 u=np.divide(ts-times[i],times[k]-times[i],out=np.zeros_like(ts),where=times[k]>times[i]).clip(0,1)[:,None]
 a=vals[i];b=vals[k];b=np.where(np.sum(a*b,axis=1,keepdims=True)<0,-b,b)
 v=a*(1-u)+b*u
 return v/np.linalg.norm(v,axis=1,keepdims=True)

def source_clip(name):
 j,r,a=anims[name];t,q,s=rest(j)
 duration=max(float(acc(j,r,x['input']).max()) for x in a['samplers'])
 ts=np.linspace(0,duration,max(2,math.ceil(duration*fps)+1))
 T=np.broadcast_to(t,(len(ts),)+t.shape).copy();Q=np.broadcast_to(q,(len(ts),)+q.shape).copy()
 for ch in a['channels']:
  target=ch['target'];i=target['node'];path=target['path'];sam=a['samplers'][ch['sampler']];times=acc(j,r,sam['input']).ravel();v=acc(j,r,sam['output'])
  if path=='rotation':Q[:,i]=quat_interp(times,v,ts)
  elif path=='translation':T[:,i]=np.stack([np.interp(ts,times,v[:,k]) for k in range(3)],axis=1)
 w=world(j,T,Q,np.broadcast_to(s,T.shape));wr=world(j,t,q,s)
 return j,w,wr,duration

def make_fightidle(j, w, u):
 # Compact orthodox martial guard from CC0 Idle_Loop with rhythmic breathing loop
 breath = np.sin(2.0 * np.pi * u)
 apply_world_rot(j, w, 'pelvis', [0, 1, 0], np.full_like(u, 18.0))
 apply_world_rot(j, w, 'thigh_l', [1, 0, 0], -10.0 + 1.5 * breath)
 apply_world_rot(j, w, 'calf_l',  [1, 0, 0],  18.0 - 2.0 * breath)
 apply_world_rot(j, w, 'foot_l',  [1, 0, 0],  -8.0 + 0.5 * breath)
 apply_world_rot(j, w, 'thigh_r', [1, 0, 0],  -4.0 + 1.5 * breath)
 apply_world_rot(j, w, 'calf_r',  [1, 0, 0],  12.0 - 2.0 * breath)
 apply_world_rot(j, w, 'foot_r',  [1, 0, 0],  -8.0 + 0.5 * breath)
 apply_world_rot(j, w, 'spine_01',[1, 0, 0],   7.0 - 1.2 * breath)
 apply_world_rot(j, w, 'spine_02',[1, 0, 0],   5.0 - 1.0 * breath)
 apply_world_rot(j, w, 'Head',    [0, 1, 0], np.full_like(u, -16.0))
 # Lead left guard forward at chin/brow level; rear right tucked by jaw
 apply_world_rot(j, w, 'upperarm_l', [1, 0, 0], -48.0 + 2.5 * breath)
 apply_world_rot(j, w, 'upperarm_l', [0, 1, 0], -18.0)
 apply_world_rot(j, w, 'lowerarm_l', [1, 0, 0], -78.0 + 3.0 * breath)
 apply_world_rot(j, w, 'upperarm_r', [1, 0, 0], -36.0 + 2.5 * breath)
 apply_world_rot(j, w, 'upperarm_r', [0, 1, 0],  18.0)
 apply_world_rot(j, w, 'lowerarm_r', [1, 0, 0], -92.0 + 3.0 * breath)
 shift = np.zeros((len(u), 3), dtype='f4')
 shift[:, 1] = -0.040 + 0.012 * breath
 apply_world_shift(j, w, 'pelvis', shift)

def make_kick(j, w, u):
 # Crisp front snap kick at solar-plexus/waist level (chamber -> snap -> retract)
 make_fightidle(j, w, np.zeros_like(u))
 hip_yaw = smooth_curve(u, [(0,0),(.22,12),(.52,18),(.78,8),(1,0)])
 th_r    = smooth_curve(u, [(0,0),(.22,-65),(.50,-104),(.76,-42),(1,0)])
 cf_r    = smooth_curve(u, [(0,0),(.22,95),(.50,8),(.76,65),(1,0)])
 ft_r    = smooth_curve(u, [(0,0),(.22,10),(.50,32),(.76,12),(1,0)])
 th_l    = smooth_curve(u, [(0,0),(.22,-10),(.50,-14),(.78,-6),(1,0)])
 cf_l    = smooth_curve(u, [(0,0),(.22,14),(.50,18),(.78,8),(1,0)])
 lean_x  = smooth_curve(u, [(0,0),(.22,4),(.50,-14),(.78,-4),(1,0)])
 arm_l   = smooth_curve(u, [(0,0),(.22,12),(.50,24),(.80,8),(1,0)])
 arm_r   = smooth_curve(u, [(0,0),(.22,-10),(.50,-18),(.80,-6),(1,0)])
 apply_world_rot(j, w, 'pelvis',   [0, 1, 0], hip_yaw)
 apply_world_rot(j, w, 'spine_01', [1, 0, 0], lean_x)
 apply_world_rot(j, w, 'thigh_l',  [1, 0, 0], th_l)
 apply_world_rot(j, w, 'calf_l',   [1, 0, 0], cf_l)
 apply_world_rot(j, w, 'thigh_r',  [1, 0, 0], th_r)
 apply_world_rot(j, w, 'calf_r',   [1, 0, 0], cf_r)
 apply_world_rot(j, w, 'foot_r',   [1, 0, 0], ft_r)
 apply_world_rot(j, w, 'upperarm_l',[1, 0, 0], arm_l)
 apply_world_rot(j, w, 'upperarm_r',[1, 0, 0], arm_r)

def make_roundkick(j, w, u):
 # Turning high roundhouse kick (pivot -> chamber -> whip across -> recover)
 make_fightidle(j, w, np.zeros_like(u))
 pivot_y = smooth_curve(u, [(0,0),(.26,52),(.58,68),(.85,22),(1,0)])
 lean_z  = smooth_curve(u, [(0,0),(.26,10),(.58,16),(.85,6),(1,0)])
 th_rx   = smooth_curve(u, [(0,0),(.24,-78),(.56,-108),(.82,-48),(1,0)])
 th_rz   = smooth_curve(u, [(0,0),(.24,-34),(.56,-46),(.82,-18),(1,0)])
 cf_r    = smooth_curve(u, [(0,0),(.24,92),(.56,6),(.82,68),(1,0)])
 sp_yaw  = smooth_curve(u, [(0,0),(.26,-16),(.58,-26),(.85,-8),(1,0)])
 apply_world_rot(j, w, 'pelvis',   [0, 1, 0], pivot_y)
 apply_world_rot(j, w, 'pelvis',   [0, 0, 1], lean_z)
 apply_world_rot(j, w, 'spine_02', [0, 1, 0], sp_yaw)
 apply_world_rot(j, w, 'thigh_r',  [1, 0, 0], th_rx)
 apply_world_rot(j, w, 'thigh_r',  [0, 0, 1], th_rz)
 apply_world_rot(j, w, 'calf_r',   [1, 0, 0], cf_r)
 shift = np.zeros((len(u), 3), dtype='f4')
 shift[:, 1] = smooth_curve(u, [(0,0),(.26,-0.04),(.58,-0.06),(.85,-0.02),(1,0)])
 apply_world_shift(j, w, 'pelvis', shift)

def make_elbow_rise(j, w, u):
 # Dipping coil followed by forward-surging rising elbow uppercut strike
 make_fightidle(j, w, np.zeros_like(u))
 dy      = smooth_curve(u, [(0,0),(.18,-0.11),(.44,0.06),(.74,-0.02),(1,0)])
 yaw_p   = smooth_curve(u, [(0,0),(.18,-22),(.44,28),(.78,8),(1,0)])
 sp_x    = smooth_curve(u, [(0,0),(.18,16),(.44,8),(.78,-2),(1,0)])
 th_bend = smooth_curve(u, [(0,0),(.18,-28),(.44,8),(.78,-6),(1,0)])
 cf_bend = smooth_curve(u, [(0,0),(.18,46),(.44,-10),(.78,10),(1,0)])
 ua_rx   = smooth_curve(u, [(0,0),(.18,28),(.44,-108),(.78,-24),(1,0)])
 ua_ry   = smooth_curve(u, [(0,0),(.18,-18),(.44,24),(.78,6),(1,0)])
 la_rx   = smooth_curve(u, [(0,0),(.18,12),(.44,-22),(.78,-8),(1,0)])
 ua_lx   = smooth_curve(u, [(0,0),(.18,10),(.44,20),(.78,6),(1,0)])
 apply_world_rot(j, w, 'pelvis',     [0, 1, 0], yaw_p)
 apply_world_rot(j, w, 'spine_01',   [1, 0, 0], sp_x)
 apply_world_rot(j, w, 'thigh_l',    [1, 0, 0], th_bend)
 apply_world_rot(j, w, 'calf_l',     [1, 0, 0], cf_bend)
 apply_world_rot(j, w, 'thigh_r',    [1, 0, 0], th_bend * 0.7)
 apply_world_rot(j, w, 'calf_r',     [1, 0, 0], cf_bend * 0.7)
 apply_world_rot(j, w, 'upperarm_r', [1, 0, 0], ua_rx)
 apply_world_rot(j, w, 'upperarm_r', [0, 1, 0], ua_ry)
 apply_world_rot(j, w, 'lowerarm_r', [1, 0, 0], la_rx)
 apply_world_rot(j, w, 'upperarm_l', [1, 0, 0], ua_lx)
 shift = np.zeros((len(u), 3), dtype='f4'); shift[:, 1] = dy
 apply_world_shift(j, w, 'pelvis', shift)

def make_aerial_kick(j, w, u):
 # Crouch -> airborne flying kick (rear leg tucked, lead leg extended) -> land
 make_fightidle(j, w, np.zeros_like(u))
 dy     = smooth_curve(u, [(0,0),(.14,-0.13),(.44,0.46),(.74,0.12),(.86,-0.10),(1,0)])
 sp_x   = smooth_curve(u, [(0,0),(.14,14),(.44,-14),(.76,10),(1,0)])
 th_r   = smooth_curve(u, [(0,0),(.14,-24),(.44,-108),(.76,-28),(1,0)])
 cf_r   = smooth_curve(u, [(0,0),(.14,36),(.44,6),(.76,34),(1,0)])
 th_l   = smooth_curve(u, [(0,0),(.14,-24),(.44,-54),(.76,-24),(1,0)])
 cf_l   = smooth_curve(u, [(0,0),(.14,38),(.44,104),(.76,34),(1,0)])
 arm_f  = smooth_curve(u, [(0,0),(.14,35),(.44,-40),(.78,12),(1,0)])
 apply_world_rot(j, w, 'spine_01',   [1, 0, 0], sp_x)
 apply_world_rot(j, w, 'thigh_r',    [1, 0, 0], th_r)
 apply_world_rot(j, w, 'calf_r',     [1, 0, 0], cf_r)
 apply_world_rot(j, w, 'thigh_l',    [1, 0, 0], th_l)
 apply_world_rot(j, w, 'calf_l',     [1, 0, 0], cf_l)
 apply_world_rot(j, w, 'upperarm_l', [1, 0, 0], arm_f)
 apply_world_rot(j, w, 'upperarm_r', [1, 0, 0], -arm_f * 0.6)
 shift = np.zeros((len(u), 3), dtype='f4'); shift[:, 1] = dy
 apply_world_shift(j, w, 'pelvis', shift)

def enc(a,dtype='f4'):return base64.b64encode(np.ascontiguousarray(a,dtype=np.dtype(dtype)).tobytes()).decode()

def mesh_parts(j,r,only=False):
 result=[]
 for node in j['nodes']:
  if 'mesh' not in node or 'skin' not in node:continue
  for p in j['meshes'][node['mesh']]['primitives']:
   at=p['attributes'];v=acc(j,r,at['POSITION']);normal=acc(j,r,at['NORMAL']);joint=acc(j,r,at['JOINTS_0']);weight=acc(j,r,at['WEIGHTS_0']);idx=acc(j,r,p['indices']).reshape(-1,3)
   if only: # underlying head, exposed forearms/hands; clothing provides the rest
    cent=v[idx].mean(1);idx=idx[(cent[:,1]>1.49)|(abs(cent[:,0])>.43)]
    if not len(idx):continue
   result.append((v,normal,joint,weight,idx))
 return result

def skinrest(j,r):
 skin=j['skins'][0];return skin['joints'],acc(j,r,skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)

def target_pose(j,source):
 sj,sw,srest,dur=source;st,qr,scale=rest(j);tw=world(j,st,qr,scale)
 sn={n['name']:i for i,n in enumerate(sj['nodes'])};par,order=hierarchy(j);F=len(sw);M=np.zeros((F,len(st),4,4),dtype='f4');M[...,3,3]=1
 for i in order:
  name=j['nodes'][i]['name']
  p=par.get(i)
  # world-space rotation transfer using bind orientation correction
  if name in sn and name not in ['root','Armature']:
   si=sn[name];sr=sw[:,si,:3,:3]@np.linalg.inv(srest[si,:3,:3])@tw[i,:3,:3]
   M[:,i,:3,:3]=sr
  elif p is not None:M[:,i,:3,:3]=M[:,p,:3,:3]@matrix(qr[i])
  else:M[:,i,:3,:3]=tw[i,:3,:3]
  if p is not None:M[:,i,:3,3]=M[:,p,:3,3]+np.einsum('fij,j->fi',M[:,p,:3,:3],st[i])
  else:M[:,i,:3,3]=tw[i,:3,3]
  if name=='pelvis' and name in sn:
   si=sn[name]
   dy=sw[:,si,1,3]-srest[si,1,3]
   M[:,i,1,3]+=dy
   # modest in-place pelvis lateral offsets, not root locomotion
   M[:,i,0,3]+=np.clip(sw[:,si,0,3]-srest[si,0,3],-.15,.15)
   M[:,i,2,3]+=np.clip(sw[:,si,2,3]-srest[si,2,3],-.2,.2)
 return M

def make_model(name,gender):
 j=json.loads(read_out('/Outfits/'+name+'.gltf'));r=read_out('/Outfits/'+name+'.bin');jb,rb=basemodel(gender)
 joints,inv=skinrest(j,r);basej,baseinv=skinrest(jb,rb)
 # transform exposed base mesh into outfit's rest using matching joint bind frames
 tw=world(j,*rest(j));baseW=world(jb,*rest(jb));jmap={jb['nodes'][v]['name']:i for i,v in enumerate(basej)}
 jnames=[j['nodes'][v]['name'] for v in joints]
 remap=np.array([jnames.index(jb['nodes'][v]['name']) for v in basej])
 transfer=tw[np.array(joints)[remap]]@baseinv
 parts=mesh_parts(j,r)
 for v,n,js,wt,idx in mesh_parts(jb,rb,True):
  mats=transfer[js]
  v2=(np.einsum('vkjl,vl->vkj',mats[...,:3,:3],v)+mats[...,:3,3]);v2=(v2*wt[...,None]).sum(1)
  n2=(np.einsum('vkjl,vl->vkj',mats[...,:3,:3],n)*wt[...,None]).sum(1)
  parts.append((v2,n2,remap[js],wt,idx))
 # unified vertex buffers
 V=[];N=[];J=[];W=[];I=[];offset=0
 for v,n,js,w,idx in parts:
  V.append(v);N.append(n);J.append(js);W.append(w);I.append(idx.reshape(-1)+offset);offset+=len(v)
 V=np.concatenate(V);N=np.concatenate(N);J=np.concatenate(J);W=np.concatenate(W);I=np.concatenate(I)
 print(name,len(V),len(I)//3)
 meshes={'v':enc(V),'n':enc(N),'j':enc(J,'u1'),'w':enc(W),'i':enc(I,'u4'),'count':len(I),'verts':len(V)}
 clips={}
 bi={x['name']:i for i,x in enumerate(j['nodes'])};pnames=['Head','pelvis','hand_l','hand_r','foot_l','foot_r','lowerarm_r','spine_03','upperarm_r','upperarm_l','calf_l','calf_r','thigh_l','thigh_r','lowerarm_l']
 for k,src in sources.items():
  m=target_pose(j,src);sm=m[:,joints]@inv
  # skin matrices in GL column major
  point=m[..., :3,3][:,[bi[x] for x in pnames]]
  clips[k]={'n':len(sm),'duration':src[3],'mat':enc(sm.transpose(0,1,3,2)),'points':enc(point)}
 return {'mesh':meshes,'clips':clips,'joints':len(joints)}

anims={}
for path in sorted(root.glob('*_Standard.glb')):
 aj,ar=glb_read(path.read_bytes())
 for a0 in aj['animations']:anims[a0['name']]=(aj,ar,a0)

clipmap={'idle': 'Idle_Loop', 'guard': 'Sword_Idle', 'walk': 'Walk_Loop', 'run': 'Jog_Fwd_Loop', 'crouch': 'Crouch_Idle_Loop', 'jump': 'NinjaJump_Start', 'air': 'NinjaJump_Idle_Loop', 'land': 'NinjaJump_Land', 'roll': 'Roll', 'jab': 'Punch_Jab', 'cross': 'Punch_Cross', 'hook': 'Melee_Hook', 'slash': 'Sword_Regular_A', 'combo': 'Sword_Regular_Combo', 'heavy': 'Sword_Heavy_Combo', 'block': 'Sword_Block', 'hit': 'Hit_Chest', 'stagger': 'Hit_Knockback', 'death': 'Death01', 'spell': 'Spell_Simple_Shoot', 'shield': 'Shield_OneShot', 'dash': 'Sword_Dash', 'sword_reverse':'Sword_Regular_B','sword_cleave':'Sword_Regular_C','head_recoil':'Hit_Head','spell_charge':'Spell_Simple_Enter'}
sources={k:source_clip(v) for k,v in clipmap.items()}
# Independently authored procedural martial-arts clips built on CC0 UAL1 Idle_Loop base posture
sources.update({
 'fightidle':   procedural_clip('Idle_Loop', 2.40, make_fightidle),
 'kick':        procedural_clip('Idle_Loop', 0.65, make_kick),
 'roundkick':   procedural_clip('Idle_Loop', 0.75, make_roundkick),
 'elbow_rise':  procedural_clip('Idle_Loop', 0.85, make_elbow_rise),
 'aerial_kick': procedural_clip('Idle_Loop', 0.84, make_aerial_kick),
})
models={}
for name,gender,key in [('Male_Peasant','Male','titan'),('Male_Ranger','Male','phantom'),('Female_Peasant','Female','viper'),('Female_Ranger','Female','void')]:
 models[key]=make_model(name,gender)
output.write_text('window.FIGHTER_DATA='+json.dumps(models,separators=(',',':'))+';\n')
