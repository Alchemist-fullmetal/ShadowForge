"""Build file://-compatible mesh, quaternion and sword packs from the bundled rig source."""
from pathlib import Path
import base64
from io import BytesIO
import json
import struct
import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
INPUT=ROOT/'source'/'rig-inputs'
rigs=json.loads((ROOT/'source'/'rig-data.js').read_text().split('=',1)[1].strip().rstrip(';'))
marks='Head pelvis hand_l hand_r foot_l foot_r lowerarm_r spine_03 upperarm_r upperarm_l calf_l calf_r thigh_l thigh_r lowerarm_l'.split()
def raw(text): return np.frombuffer(base64.b64decode(text),dtype='<f4')
def pack(data,dtype='<f4'): return base64.b64encode(np.ascontiguousarray(data,dtype=dtype).tobytes()).decode()
def emit(name,value):
    (ROOT/'assets'/(name.lower().replace('_','-')+'.js')).write_text('globalThis.'+name+'='+json.dumps(value,separators=(',',':'))+';\n')
def quat(m):
    a,b,c=m[...,0,0],m[...,1,1],m[...,2,2]
    d=np.stack((1+a-b-c,1+b-a-c,1+c-a-b,1+a+b+c),axis=-1)
    candidates=np.stack((
        np.stack((d[...,0],m[...,0,1]+m[...,1,0],m[...,0,2]+m[...,2,0],m[...,2,1]-m[...,1,2]),-1),
        np.stack((m[...,0,1]+m[...,1,0],d[...,1],m[...,1,2]+m[...,2,1],m[...,0,2]-m[...,2,0]),-1),
        np.stack((m[...,0,2]+m[...,2,0],m[...,1,2]+m[...,2,1],d[...,2],m[...,1,0]-m[...,0,1]),-1),
        np.stack((m[...,2,1]-m[...,1,2],m[...,0,2]-m[...,2,0],m[...,1,0]-m[...,0,1],d[...,3]),-1)),axis=-2)
    best=np.argmax(d,axis=-1)
    q=np.take_along_axis(candidates,best[...,None,None],axis=-2)[...,0,:]
    return q/np.linalg.norm(q,axis=-1,keepdims=True)
def access(j,b,i):
    a=j['accessors'][i];v=j['bufferViews'][a['bufferView']]
    dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']])
    c={'SCALAR':1,'VEC2':2,'VEC3':3,'MAT4':16}[a['type']]
    return np.ndarray((a['count'],c),dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',c*dt.itemsize),dt.itemsize)).copy()

result={}; sword_bind=None
for id,name in [('titan','Male_Peasant'),('phantom','Male_Ranger'),('viper','Female_Peasant'),('void','Female_Ranger')]:
    gltf=json.loads((INPUT/(name+'.gltf')).read_text())
    skin=gltf['skins'][0]; joints=skin['joints']; names=[gltf['nodes'][i]['name'] for i in joints]
    parents={child:i for i,node in enumerate(gltf['nodes']) for child in node.get('children',[])}
    def parent(node):
        while node in parents:
            node=parents[node]
            if node in joints:return joints.index(node)
        return -1
    par=[parent(i) for i in joints]
    order=[];pending=list(range(len(par)))
    while pending:
        eligible=[i for i in pending if par[i]<0 or par[i] in order]
        if not eligible:raise ValueError('Joint cycle')
        order+=eligible;pending=[i for i in pending if i not in eligible]
    inv=access(gltf,(INPUT/(name+'.bin')).read_bytes(),skin['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    bind=np.linalg.inv(inv)
    clips={}
    for clip,c in rigs[id]['clips'].items():
        sm=raw(c['mat']).reshape(-1,len(par),4,4).transpose(0,1,3,2)
        world=sm@bind
        local=world.copy()
        for i,p in enumerate(par):
            if p>=0:local[:,i]=np.linalg.solve(world[:,p],world[:,i])
        q=quat(local[...,:3,:3])
        clips[clip]=pack(np.concatenate((q,local[...,:3,3]),-1))
        if id=='phantom' and clip=='guard':
            palm=names.index('hand_r')
            fwd=np.linalg.solve(sm[0,palm,:3,:3],np.array([.13,.83,.54]))
            fwd/=np.linalg.norm(fwd)
            sword_bind=(palm,bind[palm,:3,3],fwd)
    measured=[names.index(n) for n in marks]
    feet=[{key:names.index(key+'_'+side) for key in ('thigh','calf','foot','ball')} for side in ('l','r')]
    result[id]={'parent':par,'order':order,'mark':measured,'feet':feet,'inv':pack(inv.transpose(0,2,1)),'clips':clips}
emit('JOINT_TRACKS',result)
def shadow_proxy(mesh):
    vertices=raw(mesh['v']).reshape(-1,3)
    normal=raw(mesh['n']).reshape(-1,3)
    joints=np.frombuffer(base64.b64decode(mesh['j']),dtype=np.uint8).reshape(-1,4)
    weights=raw(mesh['w']).reshape(-1,4)
    ids=np.frombuffer(base64.b64decode(mesh['i']),dtype='<u4').reshape(-1,3)
    dominant=np.take_along_axis(joints,weights.argmax(axis=1)[:,None],axis=1)
    grid=np.concatenate((np.floor(vertices/.045).astype(int),dominant),axis=1)
    _,first,remap=np.unique(grid,axis=0,return_index=True,return_inverse=True)
    faces=remap[ids]
    clean=(faces[:,0]!=faces[:,1])&(faces[:,1]!=faces[:,2])&(faces[:,0]!=faces[:,2])
    faces=faces[clean]
    _,unique=np.unique(np.sort(faces,axis=1),axis=0,return_index=True)
    faces=faces[np.sort(unique)]
    return {'v':pack(vertices[first]),'n':pack(normal[first]),'j':pack(joints[first],'u1'),
            'w':pack(weights[first]),'i':pack(faces,'<u4'),'count':int(faces.size)}
geo={k:{**v['mesh'],'shadow':shadow_proxy(v['mesh'])} for k,v in rigs.items()}
emit('FIGHTER_GEOMETRY',geo)
print('Shadow proxy triangles:',{k:('full',v['count']//3,'proxy',v['shadow']['count']//3) for k,v in geo.items()})

# Rebuild the anatomically fitted, direction-correct weapon after regenerating tracks.
from fit_sword_grip import build as fit_sword_grip
fit_sword_grip()
