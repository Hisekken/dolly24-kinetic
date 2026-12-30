# Dolly24-Kinetic

**Offline 24fps 35mm Virtual Camera Rig for Video Generation — zero login, zero server, zero external CDNs.**

Dolly24-Kinetic runs directly in any modern browser and exports mathematically locked FLF2V keyframes, linear metric depth sequences, OpenCV/CamCtrl `4×4` camera extrinsics, positive-only prompts, and a ready-to-drop ComfyUI workflow JSON inside a single `.zip` pack.

- **Live Browser App:** https://hisekken.itch.io/dolly24-kinetic
- **Run Locally / GitHub Pages:** Open `index.html` directly in your browser (or deploy this repository root to GitHub Pages with no build step).
- **License:** MIT

## Interface Preview

| Vertigo Dolly-Zoom (RGB Stage) | Whip-Pan Match-Cut (Motion Blur) |
| :---: | :---: |
| ![Vertigo Dolly-Zoom RGB preview](assets/ui_vertigo_rgb.png) | ![Whip-Pan Match-Cut RGB preview](assets/ui_whippan_rgb.png) |

| Bullet-Time Orbit (3D Frustum View) | Vertigo Dolly-Zoom (Metric Depth Map) |
| :---: | :---: |
| ![Bullet-Time Orbit 3D frustum](assets/ui_orbit_frustum.png) | ![Vertigo Dolly-Zoom metric depth map](assets/ui_vertigo_depth.png) |

## 5 Orthonormal `SO(3)` Camera Rigs

Every frame enforces `||R^T R - I|| < 1e-12` and `det(R) = +1.0` on a full-frame 35mm pinhole sensor (`sensorWidth = 36.0mm`).

| Preset | Motion Law | Key Spec |
| :--- | :--- | :--- |
| **Vertigo Dolly-Zoom** | `d(t) = d0 * f(t) / f0` counter-zoom (`28mm → 85mm`) | `0.00%` subject scale drift, `2.32×` far-background parallax surge |
| **Whip-Pan Match-Cut** | `120°` double-smootherstep S-curve yaw whip | Peak angular velocity at `t = 0.5` with calibrated directional motion blur |
| **Bullet-Time Orbit** | Constant-radius `180°` / `360°` circular arc | Smooth occlusion depth across foreground, mid portals, and skyline |
| **Dutch-Tilt Crane Drop** | Elevated jib descent (`+3.0m → +0.55m`) | Unwinds `-18°` Dutch roll to a level low-angle horizon |
| **Locked Tripod Anti-Drift** | Strictly zero translation and rotation delta | `0.000m`, `0.000°`, positive-only framing prompts |

### Coordinate & Depth Conventions
- **World:** right-handed (`+X` right, `+Y` up, `+Z` toward viewer). Subject pedestal origin at `(0, 0, 0)`, hero height `1.8m`.
- **Camera:** OpenCV / CamCtrl (`+X_cam` right, `+Y_cam` down, `+Z_cam` forward along the optical axis). `c2w` and exact inverse `w2c` are exported per frame in `camera_traj_4x4.json`.
- **Depth Maps:** linear metric depth (`Near = 255` white at `1.0m`, `Far = 0` black at `32.0m`) with HUD overlays stripped automatically on export.

## Real A/B Benchmark (`Vertigo Dolly-Zoom`)

Controlled comparison under identical diffusion settings: **`LTX-Video 0.9.8 distilled FP8`**, **`768×448`**, **`49` frames @ `24fps`**, seed **`422401`**, **`8` steps**, **`CFG 1.0`**.

| Condition | Subject Scale Ratio (target: `1.00×`) | Background Expansion Ratio (higher = true counter-zoom) | Result |
| :--- | :---: | :---: | :--- |
| **Prompt Only** (text camera instruction) | `1.31×` | `0.99×` | Subject drifts larger while background stays flat |
| **Guided FLF2V** (Dolly24 keyframes + trajectory pack) | **`1.00×`** | **`1.73×`** | Locked subject scale with real parallax expansion |

## Use in ComfyUI (3 Steps)

Ready-to-import workflow: [`workflows/comfyui_dolly24_flf2v_workflow.json`](workflows/comfyui_dolly24_flf2v_workflow.json)

1. Export a Universal Pack (`.zip`) from Dolly24-Kinetic and copy the `keyframes/` PNGs into your `ComfyUI/input/` directory (matching `keyframes/first_frame_rgb.png`, `keyframes/last_frame_rgb.png`, and `keyframes/first_frame_depth.png`).
2. Drag `workflows/comfyui_dolly24_flf2v_workflow.json` onto the ComfyUI canvas (`ltxv-2b-0.9.8-distilled-fp8.safetensors` in `CheckpointLoaderSimple` + `t5xxl_fp8_e4m3fn.safetensors` in `CLIPLoader` with `type=ltxv`, `LTXVCropGuides` wired from output slot 2 `LATENT`).
3. Queue the graph (or swap `LoadImage #3` for a batch/depth loader wired to `depth_sequence/frame_0001.png` ... for full ControlNet / depth guidance).

### Quick Notes for Other Video Engines
- **Wan 2.2 (Fun Control / I2V):** Feed `depth_sequence/frame_0001.png` ... (linear metric Near=255, Far=0) as your depth control input alongside the Wan prompt from `prompts_kling_wan_ltx_flow.txt`.
- **Kling (Frames-to-Video):** Upload `keyframes/first_frame_rgb.png` as the start frame and `keyframes/last_frame_rgb.png` as the end frame, then paste the Kling prompt from the pack.
- **Google Flow (Frames-to-Video):** Attach `keyframes/first_frame_rgb.png` and `keyframes/last_frame_rgb.png` as anchors and paste the Flow prompt (positive-only phrasing).

## Universal Export Pack Contents

- `keyframes/first_frame_rgb.png`, `mid_frame_rgb.png`, `last_frame_rgb.png`
- `keyframes/first_frame_depth.png`, `mid_frame_depth.png`, `last_frame_depth.png`
- `depth_sequence/frame_0001.png` ... (up to 25 clean metric depth PNGs)
- `camera_traj_4x4.json` (OpenCV/CamCtrl `c2w`, `w2c`, 35mm `K` intrinsics, `SO(3)` verification)
- `comfyui_dolly24_flf2v_workflow.json` (ComfyUI v0.4 graph)
- `prompts_kling_wan_ltx_flow.txt` (positive-only per-engine prompts)
- `README.txt`

## Python CLI Mirror & Tests

The Python module mirrors `camera_math.js` within `< 1e-4` across all 5 presets (requires Pillow for image rendering and `ffmpeg` only if generating `.mp4` depth sequences).

```bash
# Run the full 9-test verification suite (requires Python 3.10+ and Node.js)
python -B -m unittest discover -s tests -v

# Export a pack via CLI
python -B dolly24_generator.py --preset vertigo_dolly_zoom --out-dir ./sample_pack
```

## Roadmap & Feedback

Planned improvements — share feedback or feature requests via **GitHub Issues**:
- **16-bit EXR depth export** for linear compositing and VFX pipelines
- **Wan Fun Control** dedicated preset graphs and automated frame-batch wiring
- **Multi-shot batch queues** and custom 3D stage import

## Support

If this project helps your workflow, you can support **HISEKKEN LABS** (6GB VRAM workflows, early builds & open-source R&D):

- **Patreon (USD):** https://www.patreon.com/c/hisekken
- **Catarse (BRL / Pix):** https://www.catarse.com.br/hisekkenlabs
