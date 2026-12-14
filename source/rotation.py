"""Vectorized rotation operations used by the offline FBX/glTF importer (xyzw)."""
import numpy as np

def multiply(a,b):
    a=np.asarray(a);b=np.asarray(b)
    vector=a[...,3:]*b[...,:3]+b[...,3:]*a[...,:3]+np.cross(a[...,:3],b[...,:3])
    scalar=a[...,3]*b[...,3]-np.sum(a[...,:3]*b[...,:3],axis=-1)
    return np.concatenate((vector,scalar[...,None]),axis=-1)

def euler_xyz(degrees):
    x,y,z=np.moveaxis(np.deg2rad(degrees)*.5,-1,0)
    cx,cy,cz=np.cos(x),np.cos(y),np.cos(z)
    sx,sy,sz=np.sin(x),np.sin(y),np.sin(z)
    return np.stack((sx*cy*cz-cx*sy*sz,cx*sy*cz+sx*cy*sz,cx*cy*sz-sx*sy*cz,cx*cy*cz+sx*sy*sz),axis=-1)

def matrix(q):
    q=np.asarray(q);q=q/np.linalg.norm(q,axis=-1,keepdims=True)
    x,y,z,w=np.moveaxis(q,-1,0)
    entries=(1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
             2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
             2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y))
    return np.stack(entries,axis=-1).reshape(q.shape[:-1]+(3,3))

