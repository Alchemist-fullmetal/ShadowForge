"""Bake the 24 fps transparent sprite sheets and UI portraits from rig-data.js.
Usage: python build_sprites.py /path/to/ShadowForge
Developer dependencies: numpy, pillow (optional numba). Runtime requires none.
"""
import sys, pathlib, base64, json, math, time, os
import numpy as np
from PIL import Image

out = pathlib.Path(sys.argv[1])
assets = out / 'assets'
sprites = assets / 'sprites'
ui_dir = assets / 'ui'
sprites.mkdir(parents=True, exist_ok=True)
ui_dir.mkdir(parents=True, exist_ok=True)
models = json.loads((out / 'source' / 'rig-data.js').read_text().removeprefix('window.FIGHTER_DATA=').strip().removesuffix(';'))


def raster_mesh(v, n, j, w, ind, mat, sc, ox, oy, W, H, tint):
    """Skin, project, and depth-rasterize mesh using pure vectorized NumPy."""
    # Vectorized 4-bone linear blend skinning
    M = mat[j]  # (nv, 4, 4, 4)
    w4 = w[..., None]
    pos = np.einsum('vkij,vj->vki', M[..., :3, :3], v) + M[..., :3, 3]
    pos = (pos * w4).sum(axis=1)
    nrm = np.einsum('vkij,vj->vki', M[..., :3, :3], n)
    nrm = (nrm * w4).sum(axis=1)

    sx = ox + (pos[:, 2] * 0.985 + pos[:, 0] * 0.17) * sc
    sy = oy - pos[:, 1] * sc
    sz = pos[:, 0] * 0.985 - pos[:, 2] * 0.17
    nlen = np.maximum(1e-5, np.linalg.norm(nrm, axis=1))
    rim = (1.0 - np.minimum(1.0, np.abs(nrm[:, 0] * 0.985 - nrm[:, 2] * 0.17) / nlen)) ** 3
    top = np.maximum(0.0, nrm[:, 1] / nlen)
    base_col = np.array([0.023, 0.027, 0.035], dtype=np.float32)
    cols = np.minimum(255.0, (base_col[None, :] + tint[None, :] * (0.11 * rim[:, None] + 0.03 * top[:, None])) * 255.0)

    # Sort triangles back-to-front (painter's order with quantized raster for clean occlusion)
    tri = ind.reshape(-1, 3)
    ax, bx, cx = sx[tri[:, 0]], sx[tri[:, 1]], sx[tri[:, 2]]
    ay, by, cy = sy[tri[:, 0]], sy[tri[:, 1]], sy[tri[:, 2]]
    az, bz, cz = sz[tri[:, 0]], sz[tri[:, 1]], sz[tri[:, 2]]
    denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    valid = np.abs(denom) >= 1e-4
    tri, ax, bx, cx, ay, by, cy, az, bz, cz, denom = [
        arr[valid] for arr in (tri, ax, bx, cx, ay, by, cy, az, bz, cz, denom)
    ]

    # Rasterize triangles cleanly: batch small triangles (<=8x8 px) in pure NumPy, loop only rare large ones
    img = np.zeros((H, W, 4), dtype=np.uint8)
    depth = np.full((H, W), 1e6, dtype=np.float32)
    x0s = np.maximum(0, np.floor(np.minimum(np.minimum(ax, bx), cx)).astype(np.int32))
    x1s = np.minimum(W - 1, np.ceil(np.maximum(np.maximum(ax, bx), cx)).astype(np.int32))
    y0s = np.maximum(0, np.floor(np.minimum(np.minimum(ay, by), cy)).astype(np.int32))
    y1s = np.minimum(H - 1, np.ceil(np.maximum(np.maximum(ay, by), cy)).astype(np.int32))
    ok = (x1s >= x0s) & (y1s >= y0s)
    tri, ax, bx, cx, ay, by, cy, az, bz, cz, denom, x0s, x1s, y0s, y1s = [
        arr[ok] for arr in (tri, ax, bx, cx, ay, by, cy, az, bz, cz, denom, x0s, x1s, y0s, y1s)
    ]
    ca_arr = cols[tri[:, 0]]
    cb_arr = cols[tri[:, 1]]
    cc_arr = cols[tri[:, 2]]
    gx = np.arange(W, dtype=np.float32) + 0.5
    gy = np.arange(H, dtype=np.float32) + 0.5

    small = ((x1s - x0s) <= 7) & ((y1s - y0s) <= 7)
    if small.any():
        K = 8
        dx = np.arange(K, dtype=np.float32)[None, None, :]
        dy = np.arange(K, dtype=np.float32)[None, :, None]
        sx0 = x0s[small][:, None, None]
        sy0 = y0s[small][:, None, None]
        px = sx0.astype(np.float32) + 0.5 + dx
        py = sy0.astype(np.float32) + 0.5 + dy
        inv_d = (1.0 / denom[small])[:, None, None]
        u = ((by[small, None, None] - cy[small, None, None]) * (px - cx[small, None, None]) +
             (cx[small, None, None] - bx[small, None, None]) * (py - cy[small, None, None])) * inv_d
        v2 = ((cy[small, None, None] - ay[small, None, None]) * (px - cx[small, None, None]) +
              (ax[small, None, None] - cx[small, None, None]) * (py - cy[small, None, None])) * inv_d
        vv = 1.0 - u - v2
        in_bounds = (px < W) & (py < H)
        inside = in_bounds & (u >= 0.0) & (v2 >= 0.0) & (vv >= 0.0)
        ti, ky, kx = np.where(inside)
        if len(ti):
            py_i = (y0s[small][ti] + ky)
            px_i = (x0s[small][ti] + kx)
            u_h = u[ti, ky, kx]; v2_h = v2[ti, ky, kx]; vv_h = vv[ti, ky, kx]
            z_h = u_h * az[small][ti] + v2_h * bz[small][ti] + vv_h * cz[small][ti]
            # Sort descending by depth so nearest triangle wins on overwrite
            order = np.argsort(-z_h, kind='mergesort')
            py_o, px_o, z_o = py_i[order], px_i[order], z_h[order]
            ti_o = ti[order]
            col_o = (u_h[order, None] * ca_arr[small][ti_o] +
                     v2_h[order, None] * cb_arr[small][ti_o] +
                     vv_h[order, None] * cc_arr[small][ti_o]).astype(np.uint8)
            depth[py_o, px_o] = z_o
            img[py_o, px_o, :3] = col_o
            img[py_o, px_o, 3] = 255

    for idx_t in np.where(~small)[0]:
        x0, x1 = int(x0s[idx_t]), int(x1s[idx_t])
        y0, y1 = int(y0s[idx_t]), int(y1s[idx_t])
        inv_d = 1.0 / denom[idx_t]
        px = gx[x0:x1 + 1][None, :]
        py = gy[y0:y1 + 1][:, None]
        u = ((by[idx_t] - cy[idx_t]) * (px - cx[idx_t]) + (cx[idx_t] - bx[idx_t]) * (py - cy[idx_t])) * inv_d
        v2 = ((cy[idx_t] - ay[idx_t]) * (px - cx[idx_t]) + (ax[idx_t] - cx[idx_t]) * (py - cy[idx_t])) * inv_d
        vv = 1.0 - u - v2
        inside = (u >= 0.0) & (v2 >= 0.0) & (vv >= 0.0)
        if not inside.any():
            continue
        z2 = u * az[idx_t] + v2 * bz[idx_t] + vv * cz[idx_t]
        sub_d = depth[y0:y1 + 1, x0:x1 + 1]
        hit = inside & (z2 < sub_d)
        if not hit.any():
            continue
        sub_d[hit] = z2[hit]
        sub_img = img[y0:y1 + 1, x0:x1 + 1]
        col = u[..., None] * ca_arr[idx_t] + v2[..., None] * cb_arr[idx_t] + vv[..., None] * cc_arr[idx_t]
        sub_img[hit, :3] = col[hit].astype(np.uint8)
        sub_img[hit, 3] = 255
    return img


def decode_array(s, dt, shape):
    return np.frombuffer(base64.b64decode(s), dtype=dt).reshape(shape)


def model_arrays(m):
    a = m['mesh']
    return [
        decode_array(a['v'], 'f4', (-1, 3)),
        decode_array(a['n'], 'f4', (-1, 3)),
        decode_array(a['j'], 'u1', (-1, 4)),
        decode_array(a['w'], 'f4', (-1, 4)),
        decode_array(a['i'], 'u4', (-1,)),
    ]


def matrices(c):
    return decode_array(c['mat'], 'f4', (-1, 65, 4, 4)).transpose(0, 1, 3, 2)


def bake_one(id):
    m = models[id]
    arr = model_arrays(m)
    outmeta = {}
    start = time.time()
    for k, c in m['clips'].items():
        if selected and k not in selected:
            continue
        allm = matrices(c)
        n = max(2, math.ceil(c['duration'] * 24) + 1)
        indices = np.linspace(0, len(allm) - 1, n)
        ims = []
        for idx in indices:
            a = int(idx)
            b = min(len(allm) - 1, a + 1)
            v = idx - a
            mat = allm[a] * (1 - v) + allm[b] * v
            ims.append(Image.fromarray(raster_mesh(*arr, mat, 150.0, 220.0, 350.0, 440, 390, np.array(palette[id], dtype=np.float32))))
        boxes = [im.getbbox() for im in ims]
        boxes = [x for x in boxes if x]
        x0 = max(0, min(x[0] for x in boxes) - 2)
        y0 = max(0, min(x[1] for x in boxes) - 2)
        x1 = min(440, max(x[2] for x in boxes) + 2)
        y1 = min(390, max(x[3] for x in boxes) + 2)
        ww = x1 - x0
        hh = y1 - y0
        cols = min(n, max(1, 4096 // ww))
        rows = math.ceil(n / cols)
        atlas = Image.new('RGBA', (cols * ww, rows * hh))
        for i, im in enumerate(ims):
            atlas.paste(im.crop((x0, y0, x1, y1)), ((i % cols) * ww, (i // cols) * hh))
        name = f'{id}_{k}.webp'
        atlas.save(sprites / name, 'WEBP', lossless=True, method=0)
        outmeta[k] = {'file': 'assets/sprites/' + name, 'n': n, 'w': ww, 'h': hh, 'cols': cols, 'ox': 220 - x0, 'oy': 350 - y0, 'scale': 150}
        if k == 'fightidle':
            fi = len(ims) // 3
            box = boxes[fi] if len(boxes) == len(ims) else (x0, y0, x1, y1)
            thumb = ims[fi].crop(box)
            thumb.thumbnail((110, 145))
            canvas = Image.new('RGBA', (120, 150))
            canvas.paste(thumb, ((120 - thumb.width) // 2, (150 - thumb.height) // 2))
            canvas.save(assets / (id + '.png'))
            # Upper-body bust portrait for HUD (192x240) rendered from the same clean CC0/procedural stance
            bx0, by0, bx1, by1 = box
            bh = by1 - by0
            bust = ims[fi].crop((bx0, by0, bx1, min(by1, by0 + int(bh * 0.56))))
            bust.thumbnail((184, 232))
            pcan = Image.new('RGBA', (192, 240))
            pcan.paste(bust, ((192 - bust.width) // 2, (240 - bust.height) // 2))
            pcan.save(ui_dir / f'{id}-portrait.png')
    print(id, 'baked', len(outmeta), 'clips', round(time.time() - start, 1), 's')
    return outmeta


palette = {'titan': [0.96, 0.67, 0.4], 'phantom': [0.65, 0.8, 0.89], 'viper': [0.65, 0.84, 0.64], 'void': [0.82, 0.65, 1.0]}
selected = set(os.environ.get('ARENA_BAKE_CLIPS', '').split(',')) - {''}
bake_meta = {id: bake_one(id) for id in models}
runtime = {id: {'clips': {k: {'n': c['n'], 'duration': c['duration'], 'points': c['points'], 'sprite': bake_meta[id][k]} for k, c in model['clips'].items() if k in bake_meta[id]}} for id, model in models.items()}
if selected:
    prior = json.loads((assets / 'models.js').read_text().split('=', 1)[1].strip().removesuffix(';'))
    for id in runtime:
        prior[id]['clips'].update(runtime[id]['clips'])
    runtime = prior
(assets / 'models.js').write_text('window.FIGHTER_DATA=' + json.dumps(runtime, separators=(',', ':')) + ';\n')
