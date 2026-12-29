/* Dolly24-Kinetic — Pure 35mm Pinhole Camera Math & Trajectory Generator
 * Coordinate Convention (OpenCV / CamCtrl compatible, right-handed):
 *   World (W): +X Right, +Y Up, +Z Toward Viewer (foreground).
 *              Subject pedestal center sits at (0, 0, 0), hero height = 1.8m.
 *              Foreground framing columns at z = +1.6m.
 *              Midground portals at z = -3.0m.
 *              Architectural backwall at z = -9.5m, far skyline at z = -20.0m.
 *   Camera (C): +X_cam Right, +Y_cam Down, +Z_cam Forward (optical axis).
 *   Extrinsics: c2w = [R_c2w | C; 0 0 0 1], w2c = [R_c2w^T | -R_c2w^T * C; 0 0 0 1].
 *   SO(3) guaranteed: ||R^T R - I|| < 1e-12 and det(R) = +1.0.
 *
 * Works identically in Browser (window.Dolly24Math) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Dolly24Math = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SENSOR_WIDTH_MM = 36.0;
  var SUBJECT_HEIGHT_M = 1.8;
  var SUBJECT_BASE_Y = 0.0;
  var SUBJECT_CENTER_Y = 0.9;
  var FAR_SKYLINE_Z = -20.0;
  var BACKWALL_Z = -9.5;
  var MID_PORTAL_Z = -3.0;
  var FG_COLUMN_Z = 1.6;
  var DEG_TO_RAD = Math.PI / 180.0;
  var RAD_TO_DEG = 180.0 / Math.PI;

  var PRESETS = [
    {
      id: 'vertigo_dolly_zoom',
      label: 'Vertigo Dolly-Zoom',
      tag: 'OPTICAL LOCK',
      shortDesc: 'Hitchcock counter-zoom locking hero scale while the stage explodes in parallax.',
      defaultDurationSec: 3.0,
      defaultFps: 24,
      defaultAspect: '16:9',
      defaultStartFocalMm: 28.0,
      defaultEndFocalMm: 85.0,
      defaultAngleDeg: 0.0,
      defaultIntensity: 1.0,
      angleLabel: 'Elevation Bias (deg)',
      angleMin: -12,
      angleMax: 12,
      angleStep: 1,
      baseDistanceM: 3.6,
      targetY: 0.95,
      cameraY: 0.95,
      engines: ['Kling', 'Wan 2.2', 'LTX-Video', 'Google Flow']
    },
    {
      id: 'whip_pan_match_cut',
      label: 'Whip-Pan Match-Cut',
      tag: 'MOTION BLUR',
      shortDesc: '120 deg double-smootherstep S-curve yaw whip with calibrated mid-frame directional blur.',
      defaultDurationSec: 2.5,
      defaultFps: 24,
      defaultAspect: '16:9',
      defaultStartFocalMm: 35.0,
      defaultEndFocalMm: 35.0,
      defaultAngleDeg: 120.0,
      defaultIntensity: 1.0,
      angleLabel: 'Whip Sweep (deg)',
      angleMin: 60,
      angleMax: 180,
      angleStep: 5,
      baseDistanceM: 3.8,
      targetY: 1.05,
      cameraY: 1.15,
      engines: ['Kling', 'Wan 2.2', 'LTX-Video', 'Google Flow']
    },
    {
      id: 'bullet_time_orbit',
      label: 'Bullet-Time Orbit',
      tag: 'CONSTANT R',
      shortDesc: 'Smooth 180/360 deg constant-radius arc around the frozen subject with clean occlusion depth.',
      defaultDurationSec: 4.0,
      defaultFps: 24,
      defaultAspect: '16:9',
      defaultStartFocalMm: 35.0,
      defaultEndFocalMm: 35.0,
      defaultAngleDeg: 180.0,
      defaultIntensity: 0.35,
      angleLabel: 'Orbit Sweep (deg)',
      angleMin: 60,
      angleMax: 360,
      angleStep: 15,
      baseDistanceM: 4.4,
      targetY: 1.0,
      cameraY: 1.15,
      engines: ['Kling', 'Wan 2.2', 'LTX-Video', 'Google Flow']
    },
    {
      id: 'dutch_tilt_crane_drop',
      label: 'Dutch-Tilt Crane Drop',
      tag: 'CRANE + ROLL',
      shortDesc: 'High crane drop (+3.0m to +0.55m) unwinding a -18 deg Dutch tilt into a low-angle push.',
      defaultDurationSec: 3.0,
      defaultFps: 24,
      defaultAspect: '16:9',
      defaultStartFocalMm: 32.0,
      defaultEndFocalMm: 42.0,
      defaultAngleDeg: -18.0,
      defaultIntensity: 1.0,
      angleLabel: 'Initial Dutch Roll (deg)',
      angleMin: -30,
      angleMax: 30,
      angleStep: 1,
      baseDistanceM: 4.6,
      targetY: 1.0,
      cameraY: 3.0,
      engines: ['Kling', 'Wan 2.2', 'LTX-Video', 'Google Flow']
    },
    {
      id: 'locked_tripod_antidrift',
      label: 'Locked Tripod Anti-Drift',
      tag: 'ZERO DRIFT',
      shortDesc: 'Mathematically static frame (0.000m, 0.000 deg) paired with positive-only anti-drift prompts.',
      defaultDurationSec: 3.0,
      defaultFps: 24,
      defaultAspect: '16:9',
      defaultStartFocalMm: 50.0,
      defaultEndFocalMm: 50.0,
      defaultAngleDeg: 0.0,
      defaultIntensity: 0.0,
      angleLabel: 'Locked Tilt (deg)',
      angleMin: 0,
      angleMax: 0,
      angleStep: 1,
      baseDistanceM: 4.0,
      targetY: 1.05,
      cameraY: 1.05,
      engines: ['Kling', 'Wan 2.2', 'LTX-Video', 'Google Flow']
    }
  ];

  var PRESET_MAP = {};
  for (var pIdx = 0; pIdx < PRESETS.length; pIdx++) {
    PRESET_MAP[PRESETS[pIdx].id] = PRESETS[pIdx];
  }

  var ASPECT_RES = {
    '16:9': { width: 1280, height: 720, ratio: 16 / 9 },
    '9:16': { width: 720, height: 1280, ratio: 9 / 16 },
    '1:1': { width: 1024, height: 1024, ratio: 1.0 }
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smootherstep(t) {
    var x = clamp(t, 0.0, 1.0);
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
  }

  function smootherstepDeriv(t) {
    var x = clamp(t, 0.0, 1.0);
    return 30.0 * x * x * (1.0 - x) * (1.0 - x);
  }

  function doubleSmootherstep(t) {
    return smootherstep(smootherstep(t));
  }

  function doubleSmootherstepDeriv(t) {
    var s1 = smootherstep(t);
    return smootherstepDeriv(s1) * smootherstepDeriv(t);
  }

  function v3Sub(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function v3Add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function v3Scale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }

  function v3Dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function v3Cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function v3Norm(a) {
    return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  }

  function v3Normalize(a) {
    var n = v3Norm(a);
    if (n < 1e-12) {
      return [0.0, 0.0, -1.0];
    }
    return [a[0] / n, a[1] / n, a[2] / n];
  }

  function buildLookAtOpenCV(camPos, targetPos, rollDeg) {
    var forward = v3Normalize(v3Sub(targetPos, camPos)); // +Z_cam in world coords
    var worldUp = [0.0, 1.0, 0.0];
    var rightSeed = v3Cross(forward, worldUp);
    if (v3Norm(rightSeed) < 1e-8) {
      rightSeed = [1.0, 0.0, 0.0];
    }
    var right = v3Normalize(rightSeed); // +X_cam in world coords
    var down = v3Normalize(v3Cross(forward, right)); // +Y_cam (OpenCV down) in world coords

    var rollRad = (rollDeg || 0.0) * DEG_TO_RAD;
    if (Math.abs(rollRad) > 1e-12) {
      var cr = Math.cos(rollRad);
      var sr = Math.sin(rollRad);
      var rRolled = v3Add(v3Scale(right, cr), v3Scale(down, sr));
      var dRolled = v3Add(v3Scale(right, -sr), v3Scale(down, cr));
      right = v3Normalize(rRolled);
      down = v3Normalize(v3Cross(forward, right));
      // Ensure dRolled sign stays aligned with roll rotation
      if (v3Dot(down, dRolled) < 0) {
        down = v3Scale(down, -1.0);
      }
    }

    // Columns of R_c2w are [right, down, forward] -> det(R_c2w) = +1.0 (SO(3))
    var rC2W = [
      [right[0], down[0], forward[0]],
      [right[1], down[1], forward[1]],
      [right[2], down[2], forward[2]]
    ];

    var c2w = [
      [rC2W[0][0], rC2W[0][1], rC2W[0][2], camPos[0]],
      [rC2W[1][0], rC2W[1][1], rC2W[1][2], camPos[1]],
      [rC2W[2][0], rC2W[2][1], rC2W[2][2], camPos[2]],
      [0.0, 0.0, 0.0, 1.0]
    ];

    // w2c = [R^T | -R^T * C]
    var rW2C = [
      [rC2W[0][0], rC2W[1][0], rC2W[2][0]],
      [rC2W[0][1], rC2W[1][1], rC2W[2][1]],
      [rC2W[0][2], rC2W[1][2], rC2W[2][2]]
    ];
    var tW2C = [
      -(rW2C[0][0] * camPos[0] + rW2C[0][1] * camPos[1] + rW2C[0][2] * camPos[2]),
      -(rW2C[1][0] * camPos[0] + rW2C[1][1] * camPos[1] + rW2C[1][2] * camPos[2]),
      -(rW2C[2][0] * camPos[0] + rW2C[2][1] * camPos[1] + rW2C[2][2] * camPos[2])
    ];
    var w2c = [
      [rW2C[0][0], rW2C[0][1], rW2C[0][2], tW2C[0]],
      [rW2C[1][0], rW2C[1][1], rW2C[1][2], tW2C[1]],
      [rW2C[2][0], rW2C[2][1], rW2C[2][2], tW2C[2]],
      [0.0, 0.0, 0.0, 1.0]
    ];

    return {
      right: right,
      down: down,
      forward: forward,
      rC2W: rC2W,
      rW2C: rW2C,
      tW2C: tW2C,
      c2w: c2w,
      w2c: w2c
    };
  }

  function computeIntrinsics(focalLengthMm, width, height) {
    var aspect = width / height;
    var sensorHeightMm = SENSOR_WIDTH_MM / aspect;
    var fx = (focalLengthMm / SENSOR_WIDTH_MM) * width;
    var fy = fx;
    var cx = width * 0.5;
    var cy = height * 0.5;
    var fovXDeg = 2.0 * Math.atan(SENSOR_WIDTH_MM / (2.0 * focalLengthMm)) * RAD_TO_DEG;
    var fovYDeg = 2.0 * Math.atan(sensorHeightMm / (2.0 * focalLengthMm)) * RAD_TO_DEG;
    var K = [
      [fx, 0.0, cx],
      [0.0, fy, cy],
      [0.0, 0.0, 1.0]
    ];
    return {
      focalLengthMm: focalLengthMm,
      sensorWidthMm: SENSOR_WIDTH_MM,
      sensorHeightMm: sensorHeightMm,
      fx: fx,
      fy: fy,
      cx: cx,
      cy: cy,
      fovXDeg: fovXDeg,
      fovYDeg: fovYDeg,
      K: K
    };
  }

  function getPreset(presetId) {
    return PRESET_MAP[presetId] || PRESETS[0];
  }

  function resolveDimensions(params) {
    var aspectKey = params.aspect && ASPECT_RES[params.aspect] ? params.aspect : '16:9';
    var base = ASPECT_RES[aspectKey];
    var width = params.width ? Number(params.width) : base.width;
    var height = params.height ? Number(params.height) : base.height;
    return { width: width, height: height, aspect: aspectKey };
  }

  function normalizeParams(rawParams) {
    var p = rawParams || {};
    var preset = getPreset(p.preset || 'vertigo_dolly_zoom');
    var dims = resolveDimensions(p);
    var durationSec = clamp(p.durationSec !== undefined ? Number(p.durationSec) : preset.defaultDurationSec, 1.0, 10.0);
    var fps = clamp(p.fps !== undefined ? Math.round(Number(p.fps)) : preset.defaultFps, 8, 60);
    var startFocalMm = clamp(p.startFocalMm !== undefined ? Number(p.startFocalMm) : preset.defaultStartFocalMm, 18.0, 135.0);
    var endFocalMm = clamp(p.endFocalMm !== undefined ? Number(p.endFocalMm) : preset.defaultEndFocalMm, 18.0, 135.0);
    var angleDeg = p.angleDeg !== undefined ? Number(p.angleDeg) : preset.defaultAngleDeg;
    var intensity = clamp(p.intensity !== undefined ? Number(p.intensity) : preset.defaultIntensity, 0.0, 2.0);
    var frameCount = Math.max(2, Math.round(durationSec * fps) + 1);

    return {
      preset: preset.id,
      durationSec: durationSec,
      fps: fps,
      aspect: dims.aspect,
      width: dims.width,
      height: dims.height,
      startFocalMm: startFocalMm,
      endFocalMm: endFocalMm,
      angleDeg: angleDeg,
      intensity: intensity,
      frameCount: frameCount,
      baseDistanceM: p.baseDistanceM !== undefined ? Number(p.baseDistanceM) : preset.baseDistanceM
    };
  }

  function det3x3(m) {
    return (
      m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    );
  }

  function orthoError3x3(r) {
    var maxErr = 0.0;
    for (var i = 0; i < 3; i++) {
      for (var j = 0; j < 3; j++) {
        var dot = r[0][i] * r[0][j] + r[1][i] * r[1][j] + r[2][i] * r[2][j];
        var expected = i === j ? 1.0 : 0.0;
        var err = Math.abs(dot - expected);
        if (err > maxErr) {
          maxErr = err;
        }
      }
    }
    return maxErr;
  }

  function generateTrajectory(rawParams) {
    var params = normalizeParams(rawParams);
    var n = params.frameCount;
    var dur = params.durationSec;
    var f0 = params.startFocalMm;
    var f1 = params.endFocalMm;
    var d0 = params.baseDistanceM;
    var frames = [];

    for (var i = 0; i < n; i++) {
      var t = n > 1 ? i / (n - 1) : 0.0;
      var s1 = smootherstep(t);
      var s2 = doubleSmootherstep(t);
      var timeSec = t * dur;

      var focalMm = f0;
      var camPos = [0.0, 1.0, d0];
      var targetPos = [0.0, 1.0, 0.0];
      var yawDeg = 0.0;
      var pitchDeg = 0.0;
      var rollDeg = 0.0;
      var angularVelocityDegPerSec = 0.0;
      var motionBlurPx = 0.0;
      var distM = d0;

      if (params.preset === 'vertigo_dolly_zoom') {
        focalMm = lerp(f0, f1, s1);
        // Exact Hitchcock optical-lock equation: d(t) = d0 * (f(t) / f0)
        distM = d0 * (focalMm / f0);
        var elevRad = params.angleDeg * DEG_TO_RAD;
        var camY = 0.95 + distM * Math.sin(elevRad) * 0.28;
        var camZ = distM * Math.cos(elevRad * 0.28);
        camPos = [0.0, camY, camZ];
        targetPos = [0.0, 0.95, 0.0];
        // Recompute exact straight-line distance to origin subject plane
        distM = v3Norm(v3Sub(camPos, targetPos));
        // Lock true axial optical distance to maintain subject height invariance < 0.5%
        var exactScale = (d0 * (focalMm / f0)) / Math.max(distM, 1e-6);
        camPos = [
          targetPos[0] + (camPos[0] - targetPos[0]) * exactScale,
          targetPos[1] + (camPos[1] - targetPos[1]) * exactScale,
          targetPos[2] + (camPos[2] - targetPos[2]) * exactScale
        ];
        distM = v3Norm(v3Sub(camPos, targetPos));
        pitchDeg = Math.atan2(targetPos[1] - camPos[1], camPos[2] - targetPos[2]) * RAD_TO_DEG;
      } else if (params.preset === 'whip_pan_match_cut') {
        var sweep = params.angleDeg;
        focalMm = lerp(f0, f1, s1);
        yawDeg = -0.5 * sweep + sweep * s2;
        var dsDt = doubleSmootherstepDeriv(t) / Math.max(dur, 1e-6);
        angularVelocityDegPerSec = sweep * dsDt;
        // Tripod camera position stays fixed while panning across Scene A -> Scene B
        camPos = [0.0, 1.15, d0];
        var yawRad = yawDeg * DEG_TO_RAD;
        // At yaw = 0, look straight down -Z. Negative yaw = look left (-X), positive yaw = look right (+X).
        var lookDist = 3.8;
        targetPos = [
          camPos[0] + Math.sin(yawRad) * lookDist,
          1.05,
          camPos[2] - Math.cos(yawRad) * lookDist
        ];
        distM = d0;
        pitchDeg = Math.atan2(targetPos[1] - camPos[1], lookDist) * RAD_TO_DEG;
        // Calibrated horizontal blur proportional to angular velocity & focal length
        var intrWhip = computeIntrinsics(focalMm, params.width, params.height);
        var shutterAngleSec = 0.5 / params.fps; // 180-degree cinema shutter
        motionBlurPx = Math.abs(angularVelocityDegPerSec * DEG_TO_RAD * intrWhip.fx * shutterAngleSec) * params.intensity;
      } else if (params.preset === 'bullet_time_orbit') {
        var orbitSweep = params.angleDeg;
        focalMm = lerp(f0, f1, s1);
        yawDeg = -0.5 * orbitSweep + orbitSweep * s1;
        var orbitRad = yawDeg * DEG_TO_RAD;
        var arcElev = params.intensity * 0.9 * Math.sin(Math.PI * t);
        var radius = d0;
        camPos = [
          Math.sin(orbitRad) * radius,
          1.15 + arcElev,
          Math.cos(orbitRad) * radius
        ];
        targetPos = [0.0, 0.95, 0.0];
        distM = v3Norm(v3Sub(camPos, targetPos));
        angularVelocityDegPerSec = orbitSweep * (smootherstepDeriv(t) / Math.max(dur, 1e-6));
        var horizDist = Math.sqrt(camPos[0] * camPos[0] + camPos[2] * camPos[2]);
        pitchDeg = Math.atan2(targetPos[1] - camPos[1], horizDist) * RAD_TO_DEG;
      } else if (params.preset === 'dutch_tilt_crane_drop') {
        focalMm = lerp(f0, f1, s1);
        var craneY = lerp(3.0, 0.55, s1);
        var craneZ = lerp(5.2, 3.2, s1);
        var craneX = lerp(-0.35 * params.intensity, 0.0, s1);
        rollDeg = lerp(params.angleDeg, 0.0, s1);
        camPos = [craneX, craneY, craneZ];
        targetPos = [0.0, 1.0, 0.0];
        distM = v3Norm(v3Sub(camPos, targetPos));
        yawDeg = Math.atan2(-camPos[0], camPos[2]) * RAD_TO_DEG;
        var hD = Math.sqrt(camPos[0] * camPos[0] + camPos[2] * camPos[2]);
        pitchDeg = Math.atan2(targetPos[1] - camPos[1], hD) * RAD_TO_DEG;
        angularVelocityDegPerSec = Math.abs(params.angleDeg) * (smootherstepDeriv(t) / Math.max(dur, 1e-6));
      } else {
        // locked_tripod_antidrift: strictly zero translation & rotation drift
        focalMm = f0;
        camPos = [0.0, 1.05, d0];
        targetPos = [0.0, 1.05, 0.0];
        yawDeg = 0.0;
        pitchDeg = 0.0;
        rollDeg = 0.0;
        distM = d0;
        angularVelocityDegPerSec = 0.0;
        motionBlurPx = 0.0;
      }

      var basis = buildLookAtOpenCV(camPos, targetPos, rollDeg);
      var intr = computeIntrinsics(focalMm, params.width, params.height);

      frames.push({
        index: i,
        t: t,
        timeSec: timeSec,
        focalLengthMm: focalMm,
        fovXDeg: intr.fovXDeg,
        fovYDeg: intr.fovYDeg,
        K: intr.K,
        fx: intr.fx,
        fy: intr.fy,
        cx: intr.cx,
        cy: intr.cy,
        position: [camPos[0], camPos[1], camPos[2]],
        target: [targetPos[0], targetPos[1], targetPos[2]],
        distanceM: distM,
        yawDeg: yawDeg,
        pitchDeg: pitchDeg,
        rollDeg: rollDeg,
        angularVelocityDegPerSec: angularVelocityDegPerSec,
        motionBlurPx: motionBlurPx,
        right: basis.right,
        down: basis.down,
        forward: basis.forward,
        rC2W: basis.rC2W,
        rW2C: basis.rW2C,
        tW2C: basis.tW2C,
        c2w: basis.c2w,
        w2c: basis.w2c,
        detR: det3x3(basis.rC2W),
        orthoErr: orthoError3x3(basis.rC2W)
      });
    }

    return frames;
  }

  function projectPoint3D(pt, framePose, width, height) {
    var dx = pt[0] - framePose.position[0];
    var dy = pt[1] - framePose.position[1];
    var dz = pt[2] - framePose.position[2];

    var xc = framePose.right[0] * dx + framePose.right[1] * dy + framePose.right[2] * dz;
    var yc = framePose.down[0] * dx + framePose.down[1] * dy + framePose.down[2] * dz;
    var zc = framePose.forward[0] * dx + framePose.forward[1] * dy + framePose.forward[2] * dz;

    if (zc <= 0.05) {
      return { u: 0.0, v: 0.0, zc: zc, xc: xc, yc: yc, visible: false };
    }

    var fx = (framePose.focalLengthMm / SENSOR_WIDTH_MM) * width;
    var fy = fx;
    var cx = width * 0.5;
    var cy = height * 0.5;

    return {
      u: cx + fx * (xc / zc),
      v: cy + fy * (yc / zc),
      zc: zc,
      xc: xc,
      yc: yc,
      visible: true
    };
  }

  function computeVertigoScaleDrift(rawParams, existingFrames) {
    var params = normalizeParams(rawParams);
    var frames = existingFrames || generateTrajectory(params);
    var width = params.width;
    var height = params.height;

    var subjHeights = [];
    var bgHeights = [];
    var midHeights = [];

    for (var i = 0; i < frames.length; i++) {
      var fr = frames[i];
      var sTop = projectPoint3D([0.0, SUBJECT_BASE_Y + SUBJECT_HEIGHT_M, 0.0], fr, width, height);
      var sBot = projectPoint3D([0.0, SUBJECT_BASE_Y, 0.0], fr, width, height);
      var bgTop = projectPoint3D([0.0, 4.0, FAR_SKYLINE_Z], fr, width, height);
      var bgBot = projectPoint3D([0.0, 0.0, FAR_SKYLINE_Z], fr, width, height);
      var mTop = projectPoint3D([0.0, 3.0, MID_PORTAL_Z], fr, width, height);
      var mBot = projectPoint3D([0.0, 0.0, MID_PORTAL_Z], fr, width, height);

      var sh = Math.sqrt(Math.pow(sTop.u - sBot.u, 2) + Math.pow(sTop.v - sBot.v, 2));
      var bh = Math.sqrt(Math.pow(bgTop.u - bgBot.u, 2) + Math.pow(bgTop.v - bgBot.v, 2));
      var mh = Math.sqrt(Math.pow(mTop.u - mBot.u, 2) + Math.pow(mTop.v - mBot.v, 2));

      subjHeights.push(sh);
      bgHeights.push(bh);
      midHeights.push(mh);
    }

    var sRef = subjHeights[0] || 1.0;
    var maxDriftPct = 0.0;
    for (var j = 0; j < subjHeights.length; j++) {
      var drift = Math.abs(subjHeights[j] - sRef) / sRef * 100.0;
      if (drift > maxDriftPct) {
        maxDriftPct = drift;
      }
    }

    var bgMin = Math.min.apply(null, bgHeights);
    var bgMax = Math.max.apply(null, bgHeights);
    var bgRatio = bgMin > 1e-6 ? bgMax / bgMin : 1.0;

    return {
      subjectHeightStartPx: subjHeights[0],
      subjectHeightEndPx: subjHeights[subjHeights.length - 1],
      maxSubjectDriftPct: maxDriftPct,
      backgroundHeightStartPx: bgHeights[0],
      backgroundHeightEndPx: bgHeights[bgHeights.length - 1],
      backgroundParallaxRatio: bgRatio,
      midgroundStartPx: midHeights[0],
      midgroundEndPx: midHeights[midHeights.length - 1]
    };
  }

  function round6(v) {
    return Math.round(v * 1e6) / 1e6;
  }

  function matRound(mat) {
    return mat.map(function (row) {
      return row.map(round6);
    });
  }

  function buildCameraTrajJson(rawParams, existingFrames) {
    var params = normalizeParams(rawParams);
    var frames = existingFrames || generateTrajectory(params);
    var drift = computeVertigoScaleDrift(params, frames);

    var peakAngVel = 0.0;
    var peakBlurPx = 0.0;
    var maxOrthoErr = 0.0;
    var maxDetErr = 0.0;

    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (Math.abs(f.angularVelocityDegPerSec) > peakAngVel) {
        peakAngVel = Math.abs(f.angularVelocityDegPerSec);
      }
      if (f.motionBlurPx > peakBlurPx) {
        peakBlurPx = f.motionBlurPx;
      }
      if (f.orthoErr > maxOrthoErr) {
        maxOrthoErr = f.orthoErr;
      }
      var de = Math.abs(f.detR - 1.0);
      if (de > maxDetErr) {
        maxDetErr = de;
      }
    }

    var r0 = frames[0].rC2W;
    var p0 = frames[0].position;

    return {
      schema: 'dolly24_camera_traj_v1',
      convention: {
        handedness: 'right-handed',
        world_axes: '+X right, +Y up, +Z toward viewer',
        camera_axes: 'OpenCV/CamCtrl (+X right, +Y down, +Z forward)',
        extrinsic_note: 'c2w transforms camera-space points to world-space; w2c is exact inverse.',
        depth_convention: 'metric linear z_c in meters; depth PNG encodes near=255 (1.0m) white to far=0 (32.0m) black'
      },
      preset: params.preset,
      parameters: {
        duration_sec: round6(params.durationSec),
        fps: params.fps,
        frame_count: params.frameCount,
        aspect: params.aspect,
        width: params.width,
        height: params.height,
        sensor_width_mm: SENSOR_WIDTH_MM,
        start_focal_mm: round6(params.startFocalMm),
        end_focal_mm: round6(params.endFocalMm),
        angle_deg: round6(params.angleDeg),
        intensity: round6(params.intensity),
        base_distance_m: round6(params.baseDistanceM)
      },
      verification: {
        so3_max_ortho_error: Number(maxOrthoErr.toExponential(4)),
        so3_max_det_error: Number(maxDetErr.toExponential(4)),
        subject_scale_max_drift_pct: round6(drift.maxSubjectDriftPct),
        background_parallax_ratio: round6(drift.backgroundParallaxRatio),
        peak_angular_velocity_deg_s: round6(peakAngVel),
        peak_motion_blur_px: round6(peakBlurPx)
      },
      frames: frames.map(function (f) {
        // Compute exact relative rotation from frame 0: R_rel = R0^T * R_i
        var rRel = [
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0]
        ];
        for (var row = 0; row < 3; row++) {
          for (var col = 0; col < 3; col++) {
            rRel[row][col] = round6(
              r0[0][row] * f.rC2W[0][col] +
              r0[1][row] * f.rC2W[1][col] +
              r0[2][row] * f.rC2W[2][col]
            );
          }
        }
        return {
          frame_index: f.index,
          t: round6(f.t),
          time_sec: round6(f.timeSec),
          focal_mm: round6(f.focalLengthMm),
          fov_x_deg: round6(f.fovXDeg),
          fov_y_deg: round6(f.fovYDeg),
          distance_m: round6(f.distanceM),
          yaw_deg: round6(f.yawDeg),
          pitch_deg: round6(f.pitchDeg),
          roll_deg: round6(f.rollDeg),
          angular_velocity_deg_s: round6(f.angularVelocityDegPerSec),
          motion_blur_px: round6(f.motionBlurPx),
          position_world_m: f.position.map(round6),
          target_world_m: f.target.map(round6),
          delta_translation_m: [
            round6(f.position[0] - p0[0]),
            round6(f.position[1] - p0[1]),
            round6(f.position[2] - p0[2])
          ],
          delta_rotation_from_f0: rRel,
          K: matRound(f.K),
          c2w: matRound(f.c2w),
          w2c: matRound(f.w2c),
          det_r: round6(f.detR)
        };
      })
    };
  }

  function getSampleIndices(totalFrames, maxSamples) {
    var cap = maxSamples || 25;
    if (totalFrames <= cap) {
      var all = [];
      for (var i = 0; i < totalFrames; i++) {
        all.push(i);
      }
      return all;
    }
    var indices = [];
    for (var s = 0; s < cap; s++) {
      var idx = Math.round((s / (cap - 1)) * (totalFrames - 1));
      if (indices.length === 0 || indices[indices.length - 1] !== idx) {
        indices.push(idx);
      }
    }
    return indices;
  }

  return {
    SENSOR_WIDTH_MM: SENSOR_WIDTH_MM,
    SUBJECT_HEIGHT_M: SUBJECT_HEIGHT_M,
    SUBJECT_BASE_Y: SUBJECT_BASE_Y,
    SUBJECT_CENTER_Y: SUBJECT_CENTER_Y,
    FG_COLUMN_Z: FG_COLUMN_Z,
    MID_PORTAL_Z: MID_PORTAL_Z,
    BACKWALL_Z: BACKWALL_Z,
    FAR_SKYLINE_Z: FAR_SKYLINE_Z,
    PRESETS: PRESETS,
    ASPECT_RES: ASPECT_RES,
    getPreset: getPreset,
    normalizeParams: normalizeParams,
    smootherstep: smootherstep,
    doubleSmootherstep: doubleSmootherstep,
    doubleSmootherstepDeriv: doubleSmootherstepDeriv,
    computeIntrinsics: computeIntrinsics,
    buildLookAtOpenCV: buildLookAtOpenCV,
    generateTrajectory: generateTrajectory,
    projectPoint3D: projectPoint3D,
    computeVertigoScaleDrift: computeVertigoScaleDrift,
    buildCameraTrajJson: buildCameraTrajJson,
    getSampleIndices: getSampleIndices
  };
}));
