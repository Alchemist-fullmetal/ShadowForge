"""Build modular 2.5D arena layers, seamless perspective floors, reflectivity masks, and clean lobby hero plates.
Uses Nano Banana generated assets in source/generated/ plus procedural volcanic obsidian floor baking for rift.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
import numpy as np
import math, random

ROOT = Path(__file__).resolve().parents[1]
GEN = ROOT / 'source' / 'generated'
OUT = ROOT / 'assets' / 'arenas'
OUT.mkdir(parents=True, exist_ok=True)


def extract_chroma_rgba(img: Image.Image, mode: str) -> np.ndarray:
    """Convert green/magenta chroma-keyed sheet to RGBA uint8 with zero color-fringe halo."""
    ar = np.asarray(img.convert('RGB'), dtype=np.float32)
    r, g, b = ar[..., 0], ar[..., 1], ar[..., 2]
    if mode == 'green':
        excess = g - np.maximum(r, b)
        bg_strength = np.clip((excess - 10.0) / 38.0, 0.0, 1.0) * np.clip((g - 55.0) / 70.0, 0.0, 1.0)
        alpha = 1.0 - bg_strength
        # Aggressive despill for any pixel with excess > 2
        despill = np.clip((excess - 2.0) / 14.0, 0.0, 1.0)
        g_clean = np.minimum(g, np.maximum(r, b) * 0.96)
        g = g * (1.0 - despill) + g_clean * despill
    else:
        excess = np.minimum(r, b) - g
        bg_strength = np.clip((excess - 8.0) / 34.0, 0.0, 1.0) * np.clip((np.minimum(r, b) - 55.0) / 70.0, 0.0, 1.0)
        alpha = 1.0 - bg_strength
        despill = np.clip((excess - 1.5) / 12.0, 0.0, 1.0)
        # Neutralize magenta cast on edge pixels to warm-neutral luminance
        cap = g + 2.0
        r_clean = np.minimum(r, cap + np.maximum(0.0, r - b) * 0.45)
        b_clean = np.minimum(b, cap + np.maximum(0.0, b - r) * 0.45)
        r = r * (1.0 - despill) + r_clean * despill
        b = b * (1.0 - despill) + b_clean * despill

    # Tighten alpha edge slightly to eliminate 1px chroma halo, then pull RGB from nearest opaque pixel
    alpha_tight = np.clip((alpha - 0.14) / 0.86, 0.0, 1.0)
    rgb = np.stack([r, g, b], axis=-1)
    opaque = alpha_tight > 0.92
    # Single-pass neighbor color bleed into semi-transparent edge pixels
    bleed = rgb.copy()
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        shifted_rgb = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
        shifted_ok = np.roll(np.roll(opaque, dy, axis=0), dx, axis=1)
        use = (~opaque) & (alpha_tight > 0.02) & shifted_ok
        bleed = np.where(use[..., None], shifted_rgb, bleed)
    rgb = np.where((alpha_tight[..., None] < 0.88) & (alpha_tight[..., None] > 0.02), rgb * 0.35 + bleed * 0.65, rgb)
    rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(alpha_tight * 255.0, 0, 255)]).astype(np.uint8)
    return rgba


def connected_components(fg_mask: np.ndarray, min_pixels: int = 80):
    """Label connected components on full-res boolean mask using iterative BFS on 2x grid then map up."""
    ds = fg_mask[::2, ::2]
    h, w = ds.shape
    labels = np.zeros((h, w), dtype=np.int32)
    comps = []
    cid = 0
    for y in range(h):
        for x in range(w):
            if ds[y, x] and labels[y, x] == 0:
                cid += 1
                stack = [(y, x)]
                labels[y, x] = cid
                x0 = x1 = x
                y0 = y1 = y
                cnt = 0
                while stack:
                    cy, cx = stack.pop()
                    cnt += 1
                    if cx < x0: x0 = cx
                    if cx > x1: x1 = cx
                    if cy < y0: y0 = cy
                    if cy > y1: y1 = cy
                    for dy in (-2, -1, 0, 1, 2):
                        ny = cy + dy
                        if ny < 0 or ny >= h: continue
                        for dx in (-2, -1, 0, 1, 2):
                            nx = cx + dx
                            if nx < 0 or nx >= w: continue
                            if ds[ny, nx] and labels[ny, nx] == 0:
                                labels[ny, nx] = cid
                                stack.append((ny, nx))
                if cnt * 4 >= min_pixels:
                    comps.append({
                        'id': cid, 'area': cnt * 4,
                        'bbox': (x0 * 2, y0 * 2, min(fg_mask.shape[1], x1 * 2 + 2), min(fg_mask.shape[0], y1 * 2 + 2)),
                        'cx': (x0 + x1), 'cy': (y0 + y1),
                    })
    # Upsample label map back to full res
    up = np.repeat(np.repeat(labels, 2, axis=0), 2, axis=1)[:fg_mask.shape[0], :fg_mask.shape[1]]
    return comps, up


def save_sprite(rgba: np.ndarray, mask: np.ndarray, bbox, path: Path):
    x0, y0, x1, y1 = bbox
    pad = 4
    x0 = max(0, x0 - pad)
    y0 = max(0, y0 - pad)
    x1 = min(rgba.shape[1], x1 + pad)
    y1 = min(rgba.shape[0], y1 + pad)
    sub = rgba[y0:y1, x0:x1].copy()
    sub_mask = mask[y0:y1, x0:x1]
    # Dilate component mask by 2px so soft anti-aliased alpha fringe belongs cleanly to the component
    m_img = Image.fromarray((sub_mask.astype(np.uint8) * 255)).filter(ImageFilter.MaxFilter(5))
    keep = np.asarray(m_img) > 0
    sub[..., 3] = np.where(keep, sub[..., 3], 0)
    # Trim empty transparent border
    nz = np.where(sub[..., 3] > 6)
    if len(nz[0]) == 0:
        return
    ty0, ty1 = max(0, int(nz[0].min()) - 2), min(sub.shape[0], int(nz[0].max()) + 3)
    tx0, tx1 = max(0, int(nz[1].min()) - 2), min(sub.shape[1], int(nz[1].max()) + 3)
    out = Image.fromarray(sub[ty0:ty1, tx0:tx1], mode='RGBA')
    out.save(path, quality=92, method=6)
    print(f'  saved {path.name}: {out.size}')


def extract_all_elements():
    specs = {
        'mere': ('green', {
            'mid-left': lambda c: c['cx'] < 450,
            'fg-reeds': lambda c: 480 <= c['cx'] <= 670 and c['cy'] > 320,
            'prop': lambda c: 690 <= c['cx'] <= 870 and c['cy'] < 460 and c['area'] < 20000,
            'mid-right': lambda c: c['cx'] > 720 and c['area'] >= 20000,
        }),
        'yard': ('magenta', {
            'mid-left': lambda c: c['cx'] < 480,
            'prop': lambda c: 490 <= c['cx'] <= 660,
            'fg-girder': lambda c: 670 <= c['cx'] <= 1080 and c['cy'] < 360,
            'mid-right': lambda c: c['cx'] > 900 and c['cy'] >= 340,
        }),
        'rift': ('green', {
            'mid-left': lambda c: c['cx'] < 405,
            'prop': lambda c: 405 <= c['cx'] <= 640,
            'fg-float': lambda c: 660 <= c['cx'] <= 990 and c['cy'] > 250 and c['area'] < 65000,
            'mid-right': lambda c: c['cx'] >= 940 and c['area'] >= 65000,
        }),
        'abbey': ('green', {
            'mid-left': lambda c: c['cx'] < 330,
            'mid-right': lambda c: 330 <= c['cx'] <= 780,
            'prop': lambda c: 785 <= c['cx'] <= 990,
            'fg-graves': lambda c: c['cx'] > 990,
        }),
    }
    for key, (mode, groups) in specs.items():
        print(f'Extracting {key} elements ({mode} key)...')
        im = Image.open(GEN / f'{key}-elements.jpg')
        rgba = extract_chroma_rgba(im, mode)
        fg_mask = rgba[..., 3] > 28
        comps, label_map = connected_components(fg_mask, min_pixels=180)
        for tag, pred in groups.items():
            matched = [c for c in comps if pred(c)]
            if not matched:
                raise RuntimeError(f'No component matched {key}-{tag}! Comps: {comps}')
            mask = np.isin(label_map, [c['id'] for c in matched])
            x0 = min(c['bbox'][0] for c in matched)
            y0 = min(c['bbox'][1] for c in matched)
            x1 = max(c['bbox'][2] for c in matched)
            y1 = max(c['bbox'][3] for c in matched)
            save_sprite(rgba, mask, (x0, y0, x1, y1), OUT / f'{key}-{tag}.webp')


def make_seamless_floor(im: Image.Image) -> Image.Image:
    """Blend outer 14% horizontal edges via mirror-overlap crossfade so wide camera pans never show a seam."""
    ar = np.asarray(im.convert('RGB'), dtype=np.float32)
    h, w, _ = ar.shape
    bw = int(w * 0.14)
    # Mirror-shifted copy at the boundary for continuous texture wrap
    t = np.linspace(0.0, 1.0, bw, dtype=np.float32)[None, :, None]
    t = t * t * (3.0 - 2.0 * t)
    left_src = ar[:, :bw]
    right_src = ar[:, -bw:]
    # Blend left edge toward right_src and right edge toward left_src smoothly
    seam = 0.5 * (left_src[:, ::-1] + right_src[:, ::-1])
    out = ar.copy()
    # Cross-wrap seamlessly: roll by half and crossfade edges
    rolled = np.roll(ar, w // 2, axis=1)
    edge_blend = np.zeros((1, w, 1), dtype=np.float32)
    ramp = np.linspace(1.0, 0.0, bw, dtype=np.float32)[None, :, None]
    ramp = ramp * ramp * (3.0 - 2.0 * ramp) * 0.5
    edge_blend[:, :bw, :] = ramp
    edge_blend[:, -bw:, :] = ramp[:, ::-1, :]
    # Simple wrap crossfade: match left[0] to right[-1]
    out[:, :bw] = left_src * (1.0 - ramp) + right_src[:, ::-1] * ramp
    out[:, -bw:] = right_src * (1.0 - ramp[:, ::-1]) + left_src[:, ::-1] * ramp[:, ::-1]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def build_rift_ground() -> Image.Image:
    """Paint high-detail 1344x756 fractured volcanic obsidian & basalt fighting-stage floor strip."""
    w, h = 1344, 756
    rng = np.random.default_rng(7419)
    rand = random.Random(7419)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    ny = y / (h - 1.0)
    # Perspective factor: far horizon at top, near camera at bottom
    persp = ny ** 0.72

    def fbm(scales):
        acc = np.zeros((h, w), dtype=np.float32)
        wt = 0.0
        for gw, gh, amp in scales:
            n = Image.fromarray(rng.integers(0, 256, (gh, gw), dtype=np.uint8))
            up = np.asarray(n.resize((w, h), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
            acc += up * amp
            wt += amp
        return acc / wt

    base_noise = fbm([(18, 10, 0.45), (54, 28, 0.30), (140, 72, 0.16), (320, 160, 0.09)])
    fine_noise = fbm([(220, 120, 0.6), (480, 240, 0.4)])

    # Dark volcanic charcoal-slate gradient from misty lavender-grey horizon to rich obsidian near camera
    far_col = np.array([58.0, 56.0, 74.0])
    near_col = np.array([15.0, 16.0, 24.0])
    base = far_col * (1.0 - persp[..., None]) + near_col * persp[..., None]
    base += (base_noise[..., None] - 0.5) * np.array([18.0, 17.0, 24.0])
    base += (fine_noise[..., None] - 0.5) * 10.0

    im = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), 'RGB')
    d = ImageDraw.Draw(im, 'RGBA')

    # Perspective basalt flagstones & obsidian shards
    cursor = 0.0
    row = 0
    while cursor < h:
        rh = max(12.0, 15.0 + (cursor / h) * 78.0)
        bot = min(float(h), cursor + rh)
        # Subtle ash-dusted horizontal fracture seam
        ash_alpha = int(38 + 42 * (cursor / h))
        d.line((0, cursor, w, cursor), fill=(8, 9, 14, 210), width=max(2, int(rh * 0.06)))
        d.line((0, cursor + 2, w, cursor + 2), fill=(155, 148, 185, ash_alpha), width=1)
        col_w = 120.0 + (cursor / h) * 180.0
        off = (row % 2) * col_w * 0.5
        xx = -col_w + off
        while xx < w + col_w:
            dx_persp = (xx - w * 0.5) * (rh / 920.0)
            jitter = rand.uniform(-14, 14) * (0.4 + cursor / h)
            x_top = xx + jitter
            x_bot = xx + dx_persp + jitter * 1.15
            # Glassy obsidian facet highlight on left/top edge
            shade = rand.randint(-12, 18)
            poly = [
                (x_top + 3, cursor + 3),
                (x_top + col_w - 4, cursor + 3),
                (x_bot + col_w - 4, bot - 3),
                (x_bot + 3, bot - 3),
            ]
            facet_c = (max(0, 22 + shade), max(0, 23 + shade), max(0, 35 + shade), rand.randint(35, 95))
            d.polygon(poly, fill=facet_c)
            # Obsidian crack & subtle purple rune vein on select slabs
            if rand.random() < 0.34:
                cx = (x_top + x_bot) * 0.5 + col_w * rand.uniform(0.25, 0.75)
                cy = (cursor + bot) * 0.5
                pts = [(cx, cy)]
                for _ in range(3):
                    cx += rand.uniform(-38, 38) * (0.4 + cursor / h)
                    cy += rand.uniform(-rh * 0.32, rh * 0.32)
                    pts.append((cx, cy))
                d.line(pts, fill=(10, 10, 16, 200), width=2)
                if rand.random() < 0.25:
                    d.line(pts, fill=(168, 148, 230, 52), width=1)
            d.line((x_top, cursor, x_bot, bot), fill=(7, 8, 12, 205), width=max(2, int(2 + 2 * cursor / h)))
            d.line((x_top + 2, cursor + 2, x_bot + 2, bot - 2), fill=(138, 134, 172, 42), width=1)
            xx += col_w
        cursor = bot
        row += 1

    # Dusted ash drifts across cracks
    ash_layer = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ad = ImageDraw.Draw(ash_layer, 'RGBA')
    for _ in range(180):
        ax = rand.uniform(0, w)
        ay = rand.uniform(0, h)
        rx = rand.uniform(35, 160) * (0.4 + ay / h)
        ry = rand.uniform(4, 18) * (0.4 + ay / h)
        ad.ellipse((ax - rx, ay - ry, ax + rx, ay + ry), fill=(176, 174, 205, rand.randint(8, 22)))
    ash_layer = ash_layer.filter(ImageFilter.GaussianBlur(6))
    im = Image.alpha_composite(im.convert('RGBA'), ash_layer).convert('RGB')
    return im


def build_floors_and_specs():
    """Process all 4 floors into seamless 1344x360 fighting deck strips + specular puddle/ice maps."""
    for key in ('mere', 'yard', 'rift', 'abbey'):
        src = build_rift_ground() if key == 'rift' else Image.open(GEN / f'{key}-ground.jpg').convert('RGB')
        # Crop/resize cleanly to 1344x360 keeping the full perspective depth gradient
        floor = src.resize((1344, 360), Image.Resampling.LANCZOS)
        floor = make_seamless_floor(floor)
        # Soft feather top 18px so floor meets distant mist smoothly without a razor cut
        ar = np.asarray(floor, dtype=np.uint8)
        h, w, _ = ar.shape
        y = np.arange(h, dtype=np.float32)[:, None]
        fade = np.clip((y - 1.0) / 22.0, 0.0, 1.0)
        alpha_ch = np.broadcast_to(np.uint8(fade * 255.0), (h, w))
        rgba = np.dstack([ar, alpha_ch])
        Image.fromarray(rgba, 'RGBA').save(OUT / f'{key}-ground.webp', quality=91, method=6)

        # Compute specular/reflection mask (puddles, damp iron, obsidian glass, ice sheen)
        f_ar = np.asarray(floor, dtype=np.float32) / 255.0
        lum = f_ar[..., 0] * 0.299 + f_ar[..., 1] * 0.587 + f_ar[..., 2] * 0.114
        sat = np.max(f_ar, axis=-1) - np.min(f_ar, axis=-1)
        if key == 'mere':
            # Smooth wet puddles have higher blue/violet sheen and low local variance
            gx = np.abs(np.diff(lum, axis=1, prepend=lum[:, :1]))
            gy = np.abs(np.diff(lum, axis=0, prepend=lum[:1, :]))
            smoothness = np.clip(1.0 - (gx + gy) * 14.0, 0.0, 1.0)
            spec = np.clip((lum - 0.14) * 2.2, 0.0, 1.0) * smoothness
        elif key == 'yard':
            spec = np.clip((lum - 0.18) * 2.1, 0.0, 1.0) * 0.85
        elif key == 'rift':
            # Volcanic obsidian facets reflect softly
            spec = np.clip((0.35 - lum) * 1.4, 0.15, 0.85) * 0.72
        else:
            # Icy patches between rough snow
            spec = np.clip((0.55 - lum) * 1.8, 0.0, 0.9) * np.clip(1.0 - sat * 4.0, 0.2, 1.0)
        spec_img = Image.fromarray(np.uint8(np.clip(spec * 255.0, 0, 255)), 'L').filter(ImageFilter.GaussianBlur(1.5))
        spec_img.save(OUT / f'{key}-spec.webp', quality=88, method=6)
        print(f'  saved {key}-ground.webp + {key}-spec.webp')


def build_far_and_covers():
    """Save clean far parallax sky plates and compose crisp lobby cover art from the new layers."""
    for key in ('mere', 'yard', 'rift', 'abbey'):
        far = Image.open(GEN / f'{key}-far.jpg').convert('RGB')
        far.save(OUT / f'{key}-far.webp', quality=92, method=6)

        # Compose lobby cover plate (1344x756) from our new modular layers (zero watermarks!)
        cover = far.copy().convert('RGBA')
        mid_l = Image.open(OUT / f'{key}-mid-left.webp').convert('RGBA')
        mid_r = Image.open(OUT / f'{key}-mid-right.webp').convert('RGBA')
        ground = Image.open(OUT / f'{key}-ground.webp').convert('RGBA')
        prop = Image.open(OUT / f'{key}-prop.webp').convert('RGBA')

        # Place ground at bottom 220px
        g_res = ground.resize((1344, 240), Image.Resampling.LANCZOS)
        cover.alpha_composite(g_res, (0, 520))

        def place(sprite, x_center, y_bottom, height):
            w0, h0 = sprite.size
            nw = max(1, int(w0 * height / h0))
            s = sprite.resize((nw, height), Image.Resampling.LANCZOS)
            cover.alpha_composite(s, (int(x_center - nw / 2), int(y_bottom - height)))

        if key == 'mere':
            # Smooth misty twilight mere water band behind the pier
            water = Image.new('RGBA', (1344, 175), (0, 0, 0, 0))
            wd = ImageDraw.Draw(water, 'RGBA')
            for yy in range(175):
                t = yy / 174.0
                fade_in = min(1.0, yy / 48.0)
                a = int((fade_in ** 1.4) * (135 + 85 * t))
                wd.line((0, yy, 1344, yy), fill=(26, 23, 52, a))
            cover.alpha_composite(water, (0, 390))
            place(mid_l, 255, 608, 490)
            place(mid_r, 1085, 608, 505)
            # Reeds & subtle timber posts for bracket lanterns
            reeds = Image.open(OUT / 'mere-fg-reeds.webp').convert('RGBA')
            place(reeds, 118, 690, 185)
            place(reeds.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 1235, 690, 175)
            # Lantern posts
            pd = ImageDraw.Draw(cover, 'RGBA')
            for px in (330, 1014):
                pd.rectangle((px - 4, 412, px + 4, 540), fill=(22, 20, 32, 255))
            place(prop, 362, 505, 115)
            place(prop.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 982, 505, 115)
        elif key == 'yard':
            place(mid_l, 210, 560, 510)
            place(mid_r, 1100, 560, 380)
            girder = Image.open(OUT / 'yard-fg-girder.webp').convert('RGBA')
            place(girder, 880, 215, 210)
            place(prop, 370, 550, 310)
            place(prop, 970, 550, 310)
        elif key == 'rift':
            place(mid_l, 220, 575, 485)
            place(mid_r, 1120, 575, 485)
            flt = Image.open(OUT / 'rift-fg-float.webp').convert('RGBA')
            place(flt, 672, 340, 210)
            place(prop, 370, 545, 175)
            place(prop.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 974, 545, 175)
        else:
            place(mid_l, 180, 565, 470)
            place(mid_r, 1015, 565, 430)
            graves = Image.open(OUT / 'abbey-fg-graves.webp').convert('RGBA')
            place(graves, 1215, 585, 170)
            place(prop, 365, 550, 230)
            place(prop.transpose(Image.Transpose.FLIP_LEFT_RIGHT), 845, 550, 230)

        cover.convert('RGB').save(OUT / f'{key}.webp', quality=92, method=6)
        print(f'  saved {key}-far.webp + {key}.webp')


def build_arena_pack():
    """Bundle modular arena .webp textures as data-URI JS so WebGL2 texImage2D works cleanly over file://."""
    import base64, json
    pack = {}
    for p in sorted(OUT.glob('*.webp')):
        stem = p.stem
        # Exclude legacy -depth or raw lobby covers from runtime WebGL pack unless needed
        if stem.endswith('-depth') or stem in ('mere', 'yard', 'rift', 'abbey'):
            continue
        b64 = base64.b64encode(p.read_bytes()).decode('ascii')
        pack[stem] = 'data:image/webp;base64,' + b64
    out_js = ROOT / 'assets' / 'arena-pack.js'
    out_js.write_text('globalThis.ARENA_PACK=' + json.dumps(pack, separators=(',', ':')) + ';\n')
    print(f'  saved {out_js.name}: {len(pack)} layers ({out_js.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    extract_all_elements()
    build_floors_and_specs()
    build_far_and_covers()
    build_arena_pack()
    print('Done building modular 2.5D arena layers.')
