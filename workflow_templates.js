/* Dolly24-Kinetic — Workflow JSON, Positive-Only Engine Prompts & Pack README Generator
 * Strictly positive-language prompting (zero leaking negative camera phrases).
 * Works in Browser (window.Dolly24Templates) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Dolly24Templates = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function r1(v) {
    return (Math.round(v * 10) / 10).toFixed(1);
  }

  function r2(v) {
    return (Math.round(v * 100) / 100).toFixed(2);
  }

  function buildEnginePrompts(params, trajMeta) {
    var preset = params.preset;
    var f0 = Math.round(params.startFocalMm);
    var f1 = Math.round(params.endFocalMm);
    var dur = r1(params.durationSec);
    var fps = params.fps;
    var angle = Math.round(params.angleDeg);
    var v = (trajMeta && trajMeta.verification) || {};
    var peakVel = v.peak_angular_velocity_deg_s ? r1(v.peak_angular_velocity_deg_s) : '0.0';
    var parallax = v.background_parallax_ratio ? r2(v.background_parallax_ratio) : '1.00';

    var moveSummary = '';
    var klingPrompt = '';
    var wanPrompt = '';
    var ltxPrompt = '';
    var flowPrompt = '';

    if (preset === 'vertigo_dolly_zoom') {
      moveSummary = 'True Hitchcock Vertigo Dolly-Zoom (' + f0 + 'mm -> ' + f1 + 'mm over ' + dur + 's @ ' + fps + 'fps)';
      klingPrompt = 'Start frame locked to first_frame_rgb.png, end frame locked to last_frame_rgb.png. Continuous cinema dolly-zoom counter-tracking move: camera physically pulls straight backward while lens focal length zooms smoothly from ' + f0 + 'mm to ' + f1 + 'mm. Central subject keeps constant frame height while foreground columns pull inward and distant skyline compresses dramatically (' + parallax + 'x background perspective shift). Crisp natural film grain, physical parallax, 24fps cinema shutter.';
      wanPrompt = 'One continuous optical dolly-zoom shot over ' + dur + 's matching depth_sequence metric progression. Camera tracks straight back along the optical axis in sync with smooth telephoto compression from ' + f0 + 'mm to ' + f1 + 'mm. The centered subject remains anchored at steady vertical scale while surrounding architecture expands rapidly behind them.';
      ltxPrompt = 'FLF2V guided shot using first_frame_rgb.png at frame 0, last_frame_rgb.png at final frame, and depth_sequence control frames. Smooth counter-zoom dolly track from ' + f0 + 'mm wide perspective to ' + f1 + 'mm compressed telephoto. Rigid world geometry, consistent lighting, locked subject height, strong background depth surge.';
      flowPrompt = 'Single uninterrupted cinema take, Vertigo counter-zoom effect: lens zooms smoothly from ' + f0 + 'mm to ' + f1 + 'mm as dolly tracks backward at synchronized speed. Hero subject stays centered and fixed in screen scale while background columns and horizon loom dramatically closer, natural cinematic lighting, steady horizon.';
    } else if (preset === 'whip_pan_match_cut') {
      moveSummary = 'Whip-Pan Match-Cut (' + angle + ' deg S-curve yaw, peak ' + peakVel + ' deg/s, ' + dur + 's @ ' + fps + 'fps)';
      klingPrompt = 'Start frame locked to first_frame_rgb.png (Scene A), end frame locked to last_frame_rgb.png (Scene B). High-energy tripod whip-pan match-cut rotating ' + angle + ' degrees horizontally on an S-curve acceleration profile. Sharp opening beat, fast horizontal directional motion blur peaking at mid-clip (' + peakVel + ' deg/s), crisp landing decelerating into the end frame.';
      wanPrompt = 'Tripod-mounted whip-pan transition rotating ' + angle + ' degrees smoothly across the scene. Strong directional horizontal motion blur sweeps cleanly through the midpoint frame to seamlessly bridge Scene A into Scene B, landing crisply on the final composition.';
      ltxPrompt = 'FLF2V whip-pan match-cut guided by depth_sequence and camera_traj_4x4.json. Stationary nodal tripod point rotating ' + angle + ' degrees yaw with double-ease acceleration. Crisp start frame, intense horizontal motion streak across the middle frames, clean sharp deceleration into last_frame_rgb.png.';
      flowPrompt = 'Energetic horizontal cinema whip-pan from opening frame to closing frame over ' + dur + 's. Camera pivots briskly around a fixed tripod center through ' + angle + ' degrees, creating authentic directional shutter blur at the center beat before snapping smoothly into razor-sharp focus on the target scene.';
    } else if (preset === 'bullet_time_orbit') {
      moveSummary = 'Bullet-Time Constant-Radius Orbit (' + angle + ' deg sweep, ' + f0 + 'mm, ' + dur + 's @ ' + fps + 'fps)';
      klingPrompt = 'Start frame locked to first_frame_rgb.png, end frame locked to last_frame_rgb.png. Smooth constant-radius ' + angle + '-degree circular orbital tracking shot gliding around the stationary subject with a ' + f0 + 'mm cinema lens. Continuous parallax across foreground pillars, midground arches, and distant skyline, stable focus and consistent key light direction.';
      wanPrompt = 'Fluid ' + angle + '-degree bullet-time arc moving at constant radius around a poised central subject. Crisp 3D parallax reveals the side and depth planes of the environment cleanly in sync with depth_sequence while the subject stays sharply framed in center.';
      ltxPrompt = 'FLF2V orbital tracking move following camera_traj_4x4.json and depth_sequence. ' + angle + '-degree smooth circular orbit at constant distance on a ' + f0 + 'mm prime. Solid spatial coherence, accurate occlusion parallax behind foreground architecture, frozen hero momentum.';
      flowPrompt = 'Seamless bullet-time camera orbit arcing ' + angle + ' degrees smoothly around the central subject on a ' + f0 + 'mm prime lens. Foreground columns pass gracefully in natural depth parallax while background lighting stays physically consistent across the full ' + dur + 's move.';
    } else if (preset === 'dutch_tilt_crane_drop') {
      moveSummary = 'Dutch-Tilt Crane Drop (+3.0m -> +0.55m, ' + angle + ' deg -> 0 deg roll, ' + dur + 's @ ' + fps + 'fps)';
      klingPrompt = 'Start frame locked to first_frame_rgb.png, end frame locked to last_frame_rgb.png. Sweeping cinema crane descent dropping from high eye-line (+3.0m) down to heroic low-angle (+0.55m) while unwinding a ' + angle + '-degree Dutch roll to a dead-level horizon and gliding forward smoothly from ' + f0 + 'mm to ' + f1 + 'mm.';
      wanPrompt = 'Continuous jib crane descending cleanly from elevated angled framing down to ground-skimming hero perspective over ' + dur + 's. Horizon smoothly levels from ' + angle + ' degrees tilt to crisp flat horizontal as the lens gently pushes in toward the central subject.';
      ltxPrompt = 'FLF2V crane drop guided by depth_sequence and camera_traj_4x4.json. Camera descends monotonically from +3.0m to +0.55m height, gradually resolving a ' + angle + '-degree roll tilt into a level 0-degree horizon while keeping subject centered.';
      flowPrompt = 'Single cinematic crane move descending smoothly from elevated height down to dramatic low angle over ' + dur + 's. The frame unwinds gracefully from a subtle ' + angle + '-degree canted angle to a rock-steady level horizon, emphasizing architectural height and grounded presence.';
    } else {
      moveSummary = 'Locked Tripod Static Plate (' + f0 + 'mm prime, 0.000m translation, 0.000 deg rotation, ' + dur + 's @ ' + fps + 'fps)';
      klingPrompt = 'Rigid locked-off studio tripod composition photographed on a bolted ' + f0 + 'mm prime lens. Fixed horizon, identical corner framing, constant focal distance from first frame to final frame. All visual energy lives inside the scene through subtle subject breathing, cloth micro-drift, dust motes, and natural light shimmer across stationary architecture.';
      wanPrompt = 'Bolted heavy cinema tripod shot preserving exact architectural framing and ' + f0 + 'mm perspective geometry throughout the entire ' + dur + 's duration. Corners and floor lines stay rigidly aligned across every frame while ambient atmosphere, shadows, and subject poise evolve gently inside the static frame.';
      ltxPrompt = 'FLF2V locked-off static plate using identical framing anchors at frame 0 and final frame on a fixed ' + f0 + 'mm prime. Stationary camera coordinates with constant depth_sequence, subtle in-scene atmospheric life, crisp rock-steady vertical edges.';
      flowPrompt = 'Steady heavy-tripod master shot with bolted ' + f0 + 'mm prime optics and locked framing boundaries across the full ' + dur + 's clip. Background architecture stays completely fixed in exact alignment while subtle light, micro-expression, and ambient movement keep the frame alive and grounded.';
    }

    var text = [
      'DOLLY24-KINETIC UNIVERSAL ENGINE PROMPTS',
      '=======================================',
      'Preset: ' + preset,
      'Move Summary: ' + moveSummary,
      'Prompt Hygiene: Positive-only descriptive direction (free of leaking negation phrases).',
      '',
      '[1] KLING (Frames-to-Video / First+Last Frame)',
      klingPrompt,
      '',
      '[2] WAN 2.2 (Fun Control / I2V + Depth Sequence)',
      wanPrompt,
      '',
      '[3] LTX-VIDEO (ComfyUI FLF2V + Depth Control)',
      ltxPrompt,
      '',
      '[4] GOOGLE FLOW (Frames-to-Video)',
      flowPrompt,
      '',
      'RECOMMENDED ATTACHMENT MAP:',
      '- Start Frame Anchor : keyframes/first_frame_rgb.png',
      '- Mid Reference Check: keyframes/mid_frame_rgb.png',
      '- End Frame Anchor   : keyframes/last_frame_rgb.png',
      '- Depth Sequence     : depth_sequence/frame_0001.png ... (metric Near=255, Far=0)',
      '- 4x4 Extrinsics     : camera_traj_4x4.json (OpenCV/CamCtrl c2w + w2c + K)',
      ''
    ].join('\n');

    return {
      text: text,
      kling: klingPrompt,
      wan: wanPrompt,
      ltx: ltxPrompt,
      flow: flowPrompt,
      summary: moveSummary
    };
  }

  function buildComfyUiWorkflow(params, promptsObj, sampleCount) {
    var totalVideoFrames = Math.max(9, Math.round(params.durationSec * params.fps) + 1);
    var cfg = params.preset === 'locked_tripod_antidrift' ? 1.5 : 1.0;

    return {
      last_node_id: 16,
      last_link_id: 23,
      nodes: [
        {
          id: 1,
          type: 'LoadImage',
          pos: [40, 80],
          size: [300, 314],
          flags: {},
          order: 0,
          mode: 0,
          outputs: [
            { name: 'IMAGE', type: 'IMAGE', links: [1], slot_index: 0 },
            { name: 'MASK', type: 'MASK', links: null, slot_index: 1 }
          ],
          properties: { 'Node name for S&R': 'LoadImage' },
          widgets_values: ['keyframes/first_frame_rgb.png', 'image'],
          title: 'First Frame RGB Anchor'
        },
        {
          id: 2,
          type: 'LoadImage',
          pos: [40, 440],
          size: [300, 314],
          flags: {},
          order: 1,
          mode: 0,
          outputs: [
            { name: 'IMAGE', type: 'IMAGE', links: [2], slot_index: 0 },
            { name: 'MASK', type: 'MASK', links: null, slot_index: 1 }
          ],
          properties: { 'Node name for S&R': 'LoadImage' },
          widgets_values: ['keyframes/last_frame_rgb.png', 'image'],
          title: 'Last Frame RGB Anchor'
        },
        {
          id: 3,
          type: 'LoadImage',
          pos: [40, 800],
          size: [300, 314],
          flags: {},
          order: 2,
          mode: 0,
          outputs: [
            { name: 'IMAGE', type: 'IMAGE', links: [3], slot_index: 0 },
            { name: 'MASK', type: 'MASK', links: null, slot_index: 1 }
          ],
          properties: { 'Node name for S&R': 'LoadImage' },
          widgets_values: ['keyframes/first_frame_depth.png', 'image'],
          title: 'Depth Guide Anchor (Near=255 / Far=0)'
        },
        {
          id: 4,
          type: 'Note',
          pos: [40, -140],
          size: [720, 180],
          flags: {},
          order: 3,
          mode: 0,
          properties: { text: '' },
          widgets_values: [
            'DOLLY24-KINETIC FLF2V + DEPTH WORKFLOW (' + params.preset + ')\n' +
            'Resolution: ' + params.width + 'x' + params.height + ' | FPS: ' + params.fps + ' | Duration: ' + r1(params.durationSec) + 's (' + totalVideoFrames + ' frames)\n' +
            'Models: ltxv-2b-0.9.8-distilled-fp8.safetensors (CheckpointLoaderSimple) + t5xxl_fp8_e4m3fn.safetensors (CLIPLoader type=ltxv).\n' +
            'Exported Depth Sequence: ' + sampleCount + ' sampled PNG frames in depth_sequence/ (swap LoadImage #3 for VHS_LoadImagesPath or image batch node for full sequence control).\n' +
            'Camera Trajectory JSON: camera_traj_4x4.json (OpenCV c2w/w2c 4x4 + K intrinsics).'
          ],
          color: '#1b2845',
          bgcolor: '#0e1628'
        },
        {
          id: 5,
          type: 'CheckpointLoaderSimple',
          pos: [400, 80],
          size: [330, 98],
          flags: {},
          order: 4,
          mode: 0,
          outputs: [
            { name: 'MODEL', type: 'MODEL', links: [4], slot_index: 0 },
            { name: 'CLIP', type: 'CLIP', links: [], slot_index: 1 },
            { name: 'VAE', type: 'VAE', links: [7, 8, 9], slot_index: 2 }
          ],
          properties: { 'Node name for S&R': 'CheckpointLoaderSimple' },
          widgets_values: ['ltxv-2b-0.9.8-distilled-fp8.safetensors'],
          title: 'LTX-Video 0.9.8 Distilled Checkpoint'
        },
        {
          id: 16,
          type: 'CLIPLoader',
          pos: [400, 210],
          size: [330, 106],
          flags: {},
          order: 5,
          mode: 0,
          outputs: [
            { name: 'CLIP', type: 'CLIP', links: [5, 6], slot_index: 0 }
          ],
          properties: { 'Node name for S&R': 'CLIPLoader' },
          widgets_values: ['t5xxl_fp8_e4m3fn.safetensors', 'ltxv', 'default'],
          title: 'LTXV T5-XXL Text Encoder'
        },
        {
          id: 6,
          type: 'CLIPTextEncode',
          pos: [400, 350],
          size: [360, 170],
          flags: {},
          order: 6,
          mode: 0,
          inputs: [{ name: 'clip', type: 'CLIP', link: 5 }],
          outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING', links: [10], slot_index: 0 }],
          properties: { 'Node name for S&R': 'CLIPTextEncode' },
          widgets_values: [promptsObj.ltx],
          title: 'Positive Camera Prompt (Dolly24)'
        },
        {
          id: 7,
          type: 'CLIPTextEncode',
          pos: [400, 560],
          size: [360, 130],
          flags: {},
          order: 7,
          mode: 0,
          inputs: [{ name: 'clip', type: 'CLIP', link: 6 }],
          outputs: [{ name: 'CONDITIONING', type: 'CONDITIONING', links: [11], slot_index: 0 }],
          properties: { 'Node name for S&R': 'CLIPTextEncode' },
          widgets_values: ['low quality, flickering geometry, morphing structure, watermark, jitter, inconsistent lighting'],
          title: 'Negative Quality Guard'
        },
        {
          id: 8,
          type: 'EmptyLTXVLatentVideo',
          pos: [400, 730],
          size: [320, 130],
          flags: {},
          order: 8,
          mode: 0,
          outputs: [{ name: 'LATENT', type: 'LATENT', links: [12], slot_index: 0 }],
          properties: { 'Node name for S&R': 'EmptyLTXVLatentVideo' },
          widgets_values: [params.width, params.height, totalVideoFrames, 1],
          title: 'Latent Video Canvas'
        },
        {
          id: 9,
          type: 'LTXVAddGuide',
          pos: [820, 140],
          size: [300, 160],
          flags: {},
          order: 9,
          mode: 0,
          inputs: [
            { name: 'positive', type: 'CONDITIONING', link: 10 },
            { name: 'negative', type: 'CONDITIONING', link: 11 },
            { name: 'vae', type: 'VAE', link: 7 },
            { name: 'latent', type: 'LATENT', link: 12 },
            { name: 'image', type: 'IMAGE', link: 1 }
          ],
          outputs: [
            { name: 'positive', type: 'CONDITIONING', links: [13], slot_index: 0 },
            { name: 'negative', type: 'CONDITIONING', links: [14], slot_index: 1 },
            { name: 'latent', type: 'LATENT', links: [15], slot_index: 2 }
          ],
          properties: { 'Node name for S&R': 'LTXVAddGuide' },
          widgets_values: [0, 0.92],
          title: 'Anchor Start Frame (idx=0)'
        },
        {
          id: 10,
          type: 'LTXVAddGuide',
          pos: [820, 360],
          size: [300, 160],
          flags: {},
          order: 10,
          mode: 0,
          inputs: [
            { name: 'positive', type: 'CONDITIONING', link: 13 },
            { name: 'negative', type: 'CONDITIONING', link: 14 },
            { name: 'vae', type: 'VAE', link: 8 },
            { name: 'latent', type: 'LATENT', link: 15 },
            { name: 'image', type: 'IMAGE', link: 2 }
          ],
          outputs: [
            { name: 'positive', type: 'CONDITIONING', links: [16, 22], slot_index: 0 },
            { name: 'negative', type: 'CONDITIONING', links: [17, 23], slot_index: 1 },
            { name: 'latent', type: 'LATENT', links: [18], slot_index: 2 }
          ],
          properties: { 'Node name for S&R': 'LTXVAddGuide' },
          widgets_values: [-1, 0.88],
          title: 'Anchor End Frame (idx=-1)'
        },
        {
          id: 11,
          type: 'KSampler',
          pos: [1180, 160],
          size: [300, 262],
          flags: {},
          order: 11,
          mode: 0,
          inputs: [
            { name: 'model', type: 'MODEL', link: 4 },
            { name: 'positive', type: 'CONDITIONING', link: 16 },
            { name: 'negative', type: 'CONDITIONING', link: 17 },
            { name: 'latent_image', type: 'LATENT', link: 18 }
          ],
          outputs: [{ name: 'LATENT', type: 'LATENT', links: [19], slot_index: 0 }],
          properties: { 'Node name for S&R': 'KSampler' },
          widgets_values: [422401, 'fixed', 8, cfg, 'euler', 'simple', 1.0],
          title: 'FLF2V Distilled Sampler'
        },
        {
          id: 12,
          type: 'LTXVCropGuides',
          pos: [1180, 480],
          size: [260, 102],
          flags: {},
          order: 12,
          mode: 0,
          inputs: [
            { name: 'positive', type: 'CONDITIONING', link: 22 },
            { name: 'negative', type: 'CONDITIONING', link: 23 },
            { name: 'latent', type: 'LATENT', link: 19 }
          ],
          outputs: [
            { name: 'positive', type: 'CONDITIONING', links: [], slot_index: 0 },
            { name: 'negative', type: 'CONDITIONING', links: [], slot_index: 1 },
            { name: 'latent', type: 'LATENT', links: [20], slot_index: 2 }
          ],
          properties: { 'Node name for S&R': 'LTXVCropGuides' },
          title: 'Strip Guide Latents'
        },
        {
          id: 13,
          type: 'VAEDecode',
          pos: [1520, 220],
          size: [210, 46],
          flags: {},
          order: 13,
          mode: 0,
          inputs: [
            { name: 'samples', type: 'LATENT', link: 20 },
            { name: 'vae', type: 'VAE', link: 9 }
          ],
          outputs: [{ name: 'IMAGE', type: 'IMAGE', links: [21], slot_index: 0 }],
          properties: { 'Node name for S&R': 'VAEDecode' },
          title: 'Decode Video Frames'
        },
        {
          id: 14,
          type: 'SaveAnimatedWEBP',
          pos: [1520, 340],
          size: [300, 180],
          flags: {},
          order: 14,
          mode: 0,
          inputs: [{ name: 'images', type: 'IMAGE', link: 21 }],
          properties: { 'Node name for S&R': 'SaveAnimatedWEBP' },
          widgets_values: ['dolly24_' + params.preset, params.fps, false, 90, 'default'],
          title: 'Export Preview (Swap for VHS_VideoCombine MP4)'
        },
        {
          id: 15,
          type: 'PreviewImage',
          pos: [400, 900],
          size: [280, 260],
          flags: {},
          order: 15,
          mode: 0,
          inputs: [{ name: 'images', type: 'IMAGE', link: 3 }],
          properties: { 'Node name for S&R': 'PreviewImage' },
          title: 'Depth Anchor Preview (Wire to ControlNet / Wan Fun)'
        }
      ],
      links: [
        [1, 1, 0, 9, 4, 'IMAGE'],
        [2, 2, 0, 10, 4, 'IMAGE'],
        [3, 3, 0, 15, 0, 'IMAGE'],
        [4, 5, 0, 11, 0, 'MODEL'],
        [5, 16, 0, 6, 0, 'CLIP'],
        [6, 16, 0, 7, 0, 'CLIP'],
        [7, 5, 2, 9, 2, 'VAE'],
        [8, 5, 2, 10, 2, 'VAE'],
        [9, 5, 2, 13, 1, 'VAE'],
        [10, 6, 0, 9, 0, 'CONDITIONING'],
        [11, 7, 0, 9, 1, 'CONDITIONING'],
        [12, 8, 0, 9, 3, 'LATENT'],
        [13, 9, 0, 10, 0, 'CONDITIONING'],
        [14, 9, 1, 10, 1, 'CONDITIONING'],
        [15, 9, 2, 10, 3, 'LATENT'],
        [16, 10, 0, 11, 1, 'CONDITIONING'],
        [17, 10, 1, 11, 2, 'CONDITIONING'],
        [18, 10, 2, 11, 3, 'LATENT'],
        [19, 11, 0, 12, 2, 'LATENT'],
        [20, 12, 2, 13, 0, 'LATENT'],
        [21, 13, 0, 14, 0, 'IMAGE'],
        [22, 10, 0, 12, 0, 'CONDITIONING'],
        [23, 10, 1, 12, 1, 'CONDITIONING']
      ],
      groups: [
        { title: '1. Dolly24 Keyframe & Depth Anchors', bounding: [20, 10, 340, 1160], color: '#0047FF', font_size: 20 },
        { title: '2. Prompt, Text Encoder & Latent Setup', bounding: [380, 10, 400, 1160], color: '#1b3a5f', font_size: 20 },
        { title: '3. FLF2V Conditioning & Sampling', bounding: [800, 60, 1040, 560], color: '#007a5e', font_size: 20 }
      ],
      config: {},
      extra: {
        dolly24_meta: {
          preset: params.preset,
          fps: params.fps,
          duration_sec: params.durationSec,
          start_focal_mm: params.startFocalMm,
          end_focal_mm: params.endFocalMm,
          angle_deg: params.angleDeg,
          depth_note: 'For strict depth guidance, connect ControlNet / Wan Fun Control / LTX-Depth-LoRA to depth_sequence/frame_*.png.'
        }
      },
      version: 0.4
    };
  }

  function buildPackReadme(params) {
    return [
      'Dolly24-Kinetic Universal Camera Pack',
      '=====================================',
      'Preset: ' + params.preset + ' | ' + params.width + 'x' + params.height + ' | ' + params.fps + 'fps | ' + r1(params.durationSec) + 's',
      '1. Kling / Google Flow (FLF2V): upload keyframes/first_frame_rgb.png + last_frame_rgb.png and paste the matching prompt from prompts_kling_wan_ltx_flow.txt.',
      '2. Wan 2.2 (Fun Control / I2V): feed depth_sequence/frame_0001..PNG (Near=255 White, Far=0 Black) as depth control plus the Wan prompt.',
      '3. ComfyUI (LTX-Video / Wan): drag comfyui_dolly24_flf2v_workflow.json into ComfyUI, place keyframes/ inside ComfyUI/input/, and queue.',
      '4. Camera-Controlled Models (CamCtrl / 3D Pipelines): load camera_traj_4x4.json (right-handed OpenCV c2w/w2c 4x4 + full-frame 35mm K intrinsics).',
      '5. Tip: keep depth PNGs unmodified (linear metric z: 1.0m=255 white, 32.0m=0 black) for flicker-free optical consistency.',
      '6. Coordinate Origin: hero pedestal base at (0,0,0), subject height 1.8m, +Y up in world, +Z toward viewer.',
      '7. Positive-Only Prompting: prompts intentionally avoid leaking negation phrases so generators respect the locked camera math.'
    ].join('\n') + '\n';
  }

  return {
    buildEnginePrompts: buildEnginePrompts,
    buildComfyUiWorkflow: buildComfyUiWorkflow,
    buildPackReadme: buildPackReadme
  };
}));
