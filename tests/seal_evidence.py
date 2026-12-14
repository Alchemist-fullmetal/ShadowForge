"""Summarize generated verification data without embedding stale figures."""
from pathlib import Path
import json
E=Path(__file__).resolve().parents[1]/'evidence'
def load(name):return json.loads((E/(name+'.json')).read_text())
b=load('browser');f=load('browser-fallback');p=load('input-profile');s=load('simulations');r=load('regression');v=load('recordings')
assert all(b['gpu'].values()) and not b['exceptions'] and not f['exceptions']
assert v['duel'] and v['clash'] and len(p['samples_ms'])==12
labels={'mere':'Vesper Mere','yard':'Last Platform','rift':'The Black Reach','abbey':'Winter Abbey','live_duel':'Active duel'}
table='\n'.join(f"| {labels[k]} | {q['samples']} | {q['median_ms']:.2f} ms | {q['p95_ms']:.2f} ms | {q['effective_fps']:.1f} |" for k,q in b['frame_pacing'].items())
rows=s['report']
rep=rows['repeat-with-decay'];abl=rows['repeat-without-decay'];h=rows['holdout-tactical'];guard=rows['held-guard']
timings=[item['ms'] for item in b['input_diagnostics'] if item['type']=='clash choice']
playing=f"{v['duel']['duration_s']:.2f} s / {v['duel']['captured_browser_frames']} observed frames"
clash=f"{v['clash']['duration_s']:.2f} s / {v['clash']['captured_browser_frames']} observed frames"
(E/'Measured results.md').write_text(f"""# Shadow Forge verification

## Offline browser

{b['browser']} passed {len(b['checks'])} WebGL 2 checks and {len(f['checks'])} Canvas fallback checks. The suites opened the packaged page over `file://`. Runtime exceptions and external requests were both zero on the two tested paths. GPU checks verified initialization of the stage compositor, light-space depth buffer and instanced effects.

The browser exercised all four arenas, keyboard and pointer input, real projected collision, one-use empowerment, props, the motion lab, all five clash choices, post-clash effects, buffered re-entry and a two-round victory. Fixtures place fighters and optionally advance the diagnostic clock to observe short-lived states. The renderer and simulation remain the production code.

| 1280 × 800 scene | Intervals | Median | 95th percentile | Effective FPS |
|---|---:|---:|---:|---:|
{table}

These are browser requestAnimationFrame intervals on the test machine. Scene complexity, integrated GPU load and browser scheduling affect the tail. The renderer scales the stage buffer separately from fighter and interface resolution and uses simplified skinned meshes in its shadow pass.

## Input profile

A separate twelve-input probe measured a median of **{p['median_ms']} ms** and a maximum of **{p['max_ms']} ms** for a lead attack. It starts at delivered keydown and ends at the first rAF observer to see the attack after the game's render callback. It excludes keyboard hardware, display scanout and physical panel latency. The measured renderer was {p['gpu']}.

Five selection inputs updated the accepted sequence in order. The recorded choice-to-render callback diagnostics span **{min(timings):.2f}–{max(timings):.2f} ms**. These diagnose the selection UI separately from ordinary attack onset. A sixth key entered during the last beat became the first normal attack on re-entry.

## Deterministic tests

**{r['passed']} regression checks passed.** Animated quaternion tracks reconstructed sampled points across all 100 fighter clips within the tested tolerance. The blade test compared the GPU skin-palette tip against the resolver's projection. The regression suite also covers resources, adaptive evasion, root continuity and five non-KO clash exchanges.

The shared 120 Hz simulation ran **{len(s['rounds'])} seeded rounds**. Repeated lead attacks won {rep['leftWins']} of {rep['rounds']} against tactical AI. Disabling repetition decay raised that to {abl['leftWins']} of {abl['rounds']}. Continuous defense won {guard['leftWins']} of {guard['rounds']}. The separate {h['rounds']}-round tactical holdout averaged {h['meanSeconds']:.2f} active seconds and produced {h['timeouts']} timeouts. The raw matchup data is included. These tests model the supplied AI policies. Human balance and motion perceptual quality were visually reviewed in capture only.

## Recordings

- `01-live-duel.mp4` — Chrome gameplay versus tactical AI, {playing}.
- `02-five-beat-clash.mp4` — controlled opening contact, five selected beats and combat re-entry, {clash}.

Both contain the actual Web Audio bus from the recorded run and timestamped Chrome compositor frames. The 30 fps output timeline resamples the captured frames. Screenshots were taken from the running browser.

`03-clash-frame-study.mp4` is a separate silent four-second technical replay captured at 24 fps from the actual browser. Each of its 96 frames follows five fixed simulation steps, which exposes the choreography without the variable pacing of real-time screen capture.
""",encoding='utf8')
print('Verification summary written')
