# Shadow Forge V — GitHub Release Notes

## What Changed in This Release

1. **Restricted Asset Removal & Clean Reconstruction:**
   - Removed `BigFrontKick_mixamo.fbx`, `FightingIdle_mixamo.fbx`, `RoundHouseKick_mixamo.fbx`, `Elbow Uppercut Combo.fbx`, and `Flying Kick.fbx`.
   - Authored independent procedural forward-kinematics replacements (`fightidle`, `kick`, `roundkick`, `elbow_rise`, `aerial_kick`) in `source/build_rig_data.py` over the CC0 Quaternius `UAL1_Standard.glb` neutral base posture.
   - Rebuilt `assets/joint-tracks.js`, `assets/fighter-geometry.js`, `assets/forged-sword.js`, `assets/sockets.js`, `assets/models.js`, the 20 replacement sprite atlases (`assets/sprites/*.webp`), fighter thumbnails (`assets/*.png`), and HUD bust portraits (`assets/ui/*-portrait.png`).
   - Removed unused `source/arena-originals/` (containing third-party watermarked plates), legacy `assets/arenas/*-depth.webp`, and stale historical evidence captures.

2. **Asset Provenance & Licensing Separation:**
   - Added root `LICENSE` (MIT for original code only), `THIRD-PARTY-NOTICES.md`, `ASSET-MANIFEST.json`, `licenses/Sword_Stuffin3D.txt`, and updated `.gitignore`.
   - Documented the unresolved AI-generated arena background (`source/generated/*.jpg`) clearance caveat transparently for commercial review.

3. **Full Verification & Repository Optimization:**
   - All 7 Node.js test suites, `tests/rebuild_rigs.py`, and live headless Chromium WebGL 2 + Canvas fallback verification (`tests/verify_browser.py`) passed cleanly with freshly generated evidence in `evidence/`.
   - Excluded the rebuildable 39 MB `source/rig-data.js` cache via `.gitignore` so every tracked file stays well under GitHub's size limits (largest file: `assets/joint-tracks.js`, ~13.35 MB).
