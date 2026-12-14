"""Rebuild all four rigs from the CC0/procedural inputs and verify deterministic output."""
import base64, json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np

root = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text().split('=', 1)[1].strip().rstrip(';'))


def floats(encoded):
    return np.frombuffer(base64.b64decode(encoded), dtype='<f4')


rig_cache = root / 'source' / 'rig-data.js'
with tempfile.TemporaryDirectory() as tmp:
    path_a = Path(tmp) / 'rig-data-a.js'
    subprocess.run([sys.executable, str(root / 'source' / 'build_rig_data.py'), str(root / 'source' / 'rig-inputs'), str(path_a)], check=True)
    new = read(path_a)
    if rig_cache.exists():
        old = read(rig_cache)
    else:
        path_b = Path(tmp) / 'rig-data-b.js'
        subprocess.run([sys.executable, str(root / 'source' / 'build_rig_data.py'), str(root / 'source' / 'rig-inputs'), str(path_b)], check=True)
        old = read(path_b)
    geo = read(root / 'assets' / 'fighter-geometry.js')
    tracks = read(root / 'assets' / 'joint-tracks.js')
    result = {}
    for name, rig in old.items():
        other = new[name]
        maxima = {}
        for key in ('points', 'mat'):
            maxima[key] = max(float(np.abs(floats(c[key]) - floats(other['clips'][clip][key])).max()) for clip, c in rig['clips'].items())
        for key in ('i', 'j'):
            assert rig['mesh'][key] == other['mesh'][key] == geo[name][key]
        for key in ('v', 'n', 'w'):
            maxima[key] = float(np.abs(floats(rig['mesh'][key]) - floats(other['mesh'][key])).max())
        assert set(other['clips']) == set(tracks[name]['clips'])
        assert max(maxima.values()) < 1e-4, maxima
        result[name] = dict(clips=len(other['clips']), triangles=other['mesh']['count'] // 3, max_abs_error=maxima)
    (root / 'evidence' / 'rig-rebuild.json').write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))
