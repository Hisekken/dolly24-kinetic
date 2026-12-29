/* Dolly24-Kinetic — Deterministic 3D Architectural Studio Canvas Renderer
 * Modes:
 *   - 'rgb'     : Cinematic stage preview with framing guides, optional HUD & whip-pan directional motion blur.
 *   - 'depth'   : Clean metric linear depth map (Near=255 White @ 1.0m, Far=0 Black @ 32.0m).
 *   - 'frustum' : Isometric 3D engineering view of camera trajectory spline & keyframe frustum pyramids.
 *
 * Zero external dependencies. Supports optional custom 2.5D subject image upload at z = 0.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./camera_math.js'));
  } else {
    root.Dolly24Renderer = factory(root.Dolly24Math);
  }
}(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';

  var DEPTH_NEAR_M = 1.0;
  var DEPTH_FAR_M = 32.0;
  var KEY_LIGHT = normalizeVec([0.52, 0.72, 0.46]);

  function normalizeVec(v) {
    var n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1.0;
    return [v[0] / n, v[1] / n, v[2] / n];
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function sub3(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function shadeHex(rgb, factor, emissive) {
    var e = emissive || [0, 0, 0];
    var r = clamp(Math.round(rgb[0] * factor + e[0]), 0, 255);
    var g = clamp(Math.round(rgb[1] * factor + e[1]), 0, 255);
    var b = clamp(Math.round(rgb[2] * factor + e[2]), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function depthToGray(zc) {
    var norm = clamp((DEPTH_FAR_M - zc) / (DEPTH_FAR_M - DEPTH_NEAR_M), 0.0, 1.0);
    return Math.round(norm * 255);
  }

  function addBox(polys, cx, y0, cz, sx, sy, sz, color, opts) {
    var o = opts || {};
    var hx = sx * 0.5;
    var hz = sz * 0.5;
    var x0 = cx - hx;
    var x1 = cx + hx;
    var y1 = y0 + sy;
    var z0 = cz - hz;
    var z1 = cz + hz;

    var v = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], // back (z0)
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]  // front (z1)
    ];

    var faces = [
      { idx: [4, 5, 6, 7], n: [0, 0, 1], accent: o.frontAccent },
      { idx: [1, 0, 3, 2], n: [0, 0, -1], accent: o.backAccent },
      { idx: [5, 1, 2, 6], n: [1, 0, 0], accent: o.sideAccent },
      { idx: [0, 4, 7, 3], n: [-1, 0, 0], accent: o.sideAccent },
      { idx: [7, 6, 2, 3], n: [0, 1, 0], accent: o.topAccent },
      { idx: [0, 1, 5, 4], n: [0, -1, 0], accent: null }
    ];

    for (var i = 0; i < faces.length; i++) {
      var f = faces[i];
      if (f.n[1] < -0.5 && !o.includeBottom) {
        continue;
      }
      var pts = [v[f.idx[0]], v[f.idx[1]], v[f.idx[2]], v[f.idx[3]]];
      var fc = f.accent || color;
      polys.push({
        pts: pts,
        n: f.n,
        color: fc,
        stroke: o.stroke || null,
        emissive: o.emissive || null,
        layer: o.layer || 'arch',
        flatUnlit: !!o.flatUnlit
      });
    }
  }

  function addCylinderApprox(polys, cx, y0, cz, rBot, rTop, sy, sides, color, opts) {
    var o = opts || {};
    var y1 = y0 + sy;
    var topPts = [];
    for (var i = 0; i < sides; i++) {
      var a0 = (i / sides) * Math.PI * 2.0 + (o.phase || 0.0);
      var a1 = ((i + 1) / sides) * Math.PI * 2.0 + (o.phase || 0.0);
      var p0 = [cx + Math.cos(a0) * rBot, y0, cz + Math.sin(a0) * rBot];
      var p1 = [cx + Math.cos(a1) * rBot, y0, cz + Math.sin(a1) * rBot];
      var p2 = [cx + Math.cos(a1) * rTop, y1, cz + Math.sin(a1) * rTop];
      var p3 = [cx + Math.cos(a0) * rTop, y1, cz + Math.sin(a0) * rTop];
      var am = 0.5 * (a0 + a1);
      var nx = Math.cos(am);
      var nz = Math.sin(am);
      polys.push({
        pts: [p0, p1, p2, p3],
        n: normalizeVec([nx, (rBot - rTop) / Math.max(sy, 1e-4), nz]),
        color: color,
        stroke: o.stroke || null,
        emissive: o.emissive || null,
        layer: o.layer || 'hero'
      });
      topPts.push(p3);
    }
    if (rTop > 0.01) {
      polys.push({
        pts: topPts,
        n: [0, 1, 0],
        color: o.topColor || color,
        stroke: o.stroke || null,
        emissive: o.emissive || null,
        layer: o.layer || 'hero'
      });
    }
  }

  function buildStageGeometry(hasCustomImage) {
    var polys = [];

    // ---- 1. FAR SKYLINE (z = -20.0m, huge vertical parallax cues) ----
    var skylineDefs = [
      [-23.0, 2.8, 2.2, 8.8, [26, 36, 56]],
      [-18.8, 3.0, 2.2, 11.4, [22, 32, 50]],
      [-14.6, 2.8, 2.0, 7.6, [30, 42, 66]],
      [-10.4, 3.0, 2.4, 10.6, [24, 34, 54]],
      [-6.0, 2.8, 2.2, 8.9, [32, 46, 72]],
      [-2.0, 2.6, 2.4, 11.8, [28, 40, 66]],
      [1.8, 2.8, 2.4, 9.8, [34, 48, 76]],
      [5.8, 2.8, 2.2, 12.2, [24, 35, 58]],
      [10.2, 3.0, 2.4, 8.4, [30, 42, 66]],
      [14.6, 3.0, 2.2, 10.8, [22, 31, 48]],
      [19.0, 3.2, 2.4, 9.2, [28, 38, 60]],
      [23.4, 3.0, 2.2, 7.4, [24, 34, 52]]
    ];
    for (var s = 0; s < skylineDefs.length; s++) {
      var sd = skylineDefs[s];
      addBox(polys, sd[0], 0.0, M.FAR_SKYLINE_Z, sd[1], sd[3], sd[2], sd[4], {
        layer: 'skyline',
        stroke: 'rgba(100,150,255,0.16)',
        frontAccent: sd[4]
      });
      // Subtle architectural lighting slats on skyline towers for clean Dolly-Zoom surge
      var bandY = sd[3] * 0.56;
      addBox(polys, sd[0], bandY, M.FAR_SKYLINE_Z + sd[2] * 0.5 + 0.02, sd[1] * 0.72, 0.14, 0.04, [38, 86, 178], {
        layer: 'skyline',
        emissive: [12, 34, 88],
        flatUnlit: true
      });
      addBox(polys, sd[0], bandY - 0.65, M.FAR_SKYLINE_Z + sd[2] * 0.5 + 0.02, sd[1] * 0.72, 0.10, 0.04, [38, 86, 178], {
        layer: 'skyline',
        emissive: [10, 28, 72],
        flatUnlit: true
      });
      addBox(polys, sd[0], bandY - 1.30, M.FAR_SKYLINE_Z + sd[2] * 0.5 + 0.02, sd[1] * 0.56, 0.09, 0.04, [110, 148, 210], {
        layer: 'skyline',
        emissive: [20, 32, 58],
        flatUnlit: true
      });
    }

    // ---- 2. BACKWALL ARCHITECTURAL COLONNADE (z = -9.5m) ----
    for (var b = -6; b <= 6; b++) {
      var bx = b * 2.15;
      addBox(polys, bx, 0.0, M.BACKWALL_Z, 0.62, 5.4, 0.55, [40, 48, 66], {
        layer: 'backwall',
        stroke: 'rgba(130,165,230,0.15)'
      });
      if (Math.abs(b) % 2 === 1) {
        addBox(polys, bx, 0.35, M.BACKWALL_Z + 0.29, 0.09, 4.4, 0.05, [0, 96, 255], {
          layer: 'backwall',
          emissive: [0, 75, 225],
          flatUnlit: true
        });
      }
    }
    // Backwall lintel beam
    addBox(polys, 0.0, 5.0, M.BACKWALL_Z, 26.8, 0.55, 0.72, [46, 54, 74], {
      layer: 'backwall',
      stroke: 'rgba(130,165,230,0.18)'
    });

    // ---- 3. MIDGROUND PORTALS & FLANKING SCENE MARKERS (z = -3.0m) ----
    var portalXs = [-6.2, -2.05, 2.05, 6.2];
    for (var p = 0; p < portalXs.length; p++) {
      var px = portalXs[p];
      addBox(polys, px, 0.0, M.MID_PORTAL_Z, 0.36, 3.05, 0.42, [58, 67, 86], {
        layer: 'mid',
        stroke: 'rgba(170,200,245,0.22)'
      });
    }
    // Central midground arch beam
    addBox(polys, 0.0, 2.85, M.MID_PORTAL_Z, 4.46, 0.30, 0.46, [66, 76, 98], {
      layer: 'mid',
      stroke: 'rgba(190,210,250,0.24)'
    });
    // Left & Right Scene A/B whip-pan landmarks
    // Scene A (left, warm amber-orange landmark pillar)
    addBox(polys, -4.65, 0.0, 0.4, 0.65, 1.95, 0.65, [72, 60, 56], {
      layer: 'landmark',
      stroke: 'rgba(255,140,80,0.35)'
    });
    addBox(polys, -4.65, 1.35, 0.74, 0.46, 0.22, 0.05, [255, 92, 24], {
      layer: 'landmark',
      emissive: [185, 60, 10],
      flatUnlit: true
    });
    // Scene B (right, emerald-cobalt landmark pillar)
    addBox(polys, 4.65, 0.0, 0.4, 0.65, 1.95, 0.65, [48, 66, 72], {
      layer: 'landmark',
      stroke: 'rgba(0,230,118,0.35)'
    });
    addBox(polys, 4.65, 1.35, 0.74, 0.46, 0.22, 0.05, [0, 230, 118], {
      layer: 'landmark',
      emissive: [0, 165, 85],
      flatUnlit: true
    });

    // ---- 4. FOREGROUND FRAMING COLUMNS / ARCH (z = +1.6m) ----
    // Positioned at x = ±1.20m so Dolly-Zoom sweeps them sharply inward from frame edge toward hero.
    var fgCols = [-1.20, 1.20];
    for (var fc = 0; fc < fgCols.length; fc++) {
      var fx = fgCols[fc];
      addBox(polys, fx, 0.0, M.FG_COLUMN_Z, 0.22, 3.25, 0.24, [76, 84, 102], {
        layer: 'fg',
        stroke: 'rgba(210,225,255,0.26)'
      });
      // Base plinth
      addBox(polys, fx, 0.0, M.FG_COLUMN_Z, 0.30, 0.16, 0.32, [60, 68, 84], {
        layer: 'fg',
        stroke: 'rgba(190,210,245,0.25)'
      });
      // Subtle vertical LED strip facing camera
      addBox(polys, fx, 0.4, M.FG_COLUMN_Z + 0.13, 0.032, 2.35, 0.025, [0, 115, 255], {
        layer: 'fg',
        emissive: [0, 95, 245],
        flatUnlit: true
      });
    }
    // Overhead foreground header beam
    addBox(polys, 0.0, 3.05, M.FG_COLUMN_Z, 2.74, 0.24, 0.28, [68, 76, 94], {
      layer: 'fg',
      stroke: 'rgba(200,220,255,0.22)'
    });

    // ---- 5. HERO PEDESTAL & STYLIZED 1.8m CINEMA FIGURE (z = 0.0m) ----
    addCylinderApprox(polys, 0.0, 0.0, 0.0, 0.54, 0.48, 0.36, 8, [62, 70, 88], {
      layer: 'hero',
      topColor: [84, 94, 116],
      stroke: 'rgba(180,205,255,0.26)'
    });
    // Optical-lock emerald ring on pedestal rim
    addCylinderApprox(polys, 0.0, 0.34, 0.0, 0.50, 0.50, 0.035, 8, [0, 230, 118], {
      layer: 'hero',
      emissive: [0, 150, 72],
      flatUnlit: true
    });

    if (!hasCustomImage) {
      // Sculpted studio mannequin / camera stand-in (exact height 1.80m on pedestal)
      // Pedestal inner riser pad
      addCylinderApprox(polys, 0.0, 0.36, 0.0, 0.34, 0.31, 0.04, 10, [44, 52, 68], {
        layer: 'hero',
        stroke: 'rgba(180,205,255,0.22)'
      });
      // Tapered stance legs (0.40 -> 0.94m)
      addCylinderApprox(polys, -0.095, 0.40, 0.0, 0.068, 0.088, 0.54, 8, [160, 170, 190], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.12)'
      });
      addCylinderApprox(polys, 0.095, 0.40, 0.0, 0.068, 0.088, 0.54, 8, [160, 170, 190], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.12)'
      });
      // Pelvis / Waist core (0.92 -> 1.14m)
      addCylinderApprox(polys, 0.0, 0.92, 0.0, 0.155, 0.195, 0.22, 10, [186, 196, 216], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.14)'
      });
      // Sculpted upper torso (1.14 -> 1.49m)
      addCylinderApprox(polys, 0.0, 1.14, 0.0, 0.18, 0.245, 0.35, 10, [216, 224, 240], {
        layer: 'hero',
        topColor: [232, 238, 248],
        stroke: 'rgba(255,255,255,0.16)'
      });
      // Subtle sternum optical reference bar facing +Z
      addBox(polys, 0.0, 1.29, 0.22, 0.11, 0.06, 0.03, [0, 71, 255], {
        layer: 'hero',
        emissive: [0, 70, 225],
        flatUnlit: true
      });
      // Tapered sculpted arms
      addCylinderApprox(polys, -0.275, 0.98, 0.0, 0.052, 0.072, 0.47, 8, [176, 186, 206], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.12)'
      });
      addCylinderApprox(polys, 0.275, 0.98, 0.0, 0.052, 0.072, 0.47, 8, [176, 186, 206], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.12)'
      });
      // Neck (1.49 -> 1.56m)
      addCylinderApprox(polys, 0.0, 1.49, 0.0, 0.058, 0.058, 0.07, 8, [168, 178, 198], {
        layer: 'hero'
      });
      // Sculpted oval-faceted studio head (1.56 -> 1.80m EXACT SUBJECT HEIGHT!)
      addCylinderApprox(polys, 0.0, 1.56, 0.0, 0.095, 0.118, 0.13, 12, [232, 237, 246], {
        layer: 'hero',
        stroke: 'rgba(255,255,255,0.14)'
      });
      addCylinderApprox(polys, 0.0, 1.69, 0.0, 0.118, 0.088, 0.075, 12, [238, 242, 250], {
        layer: 'hero',
        topColor: [246, 249, 255],
        stroke: 'rgba(255,255,255,0.14)'
      });
      addCylinderApprox(polys, 0.0, 1.765, 0.0, 0.088, 0.042, 0.035, 12, [242, 246, 252], {
        layer: 'hero',
        topColor: [252, 253, 255]
      });
      // Clean optical front-orientation visor facing +Z
      addBox(polys, 0.0, 1.635, 0.114, 0.12, 0.026, 0.024, [229, 255, 0], {
        layer: 'hero',
        emissive: [185, 210, 0],
        flatUnlit: true
      });
    }

    return polys;
  }

  function drawSkyAndGroundGrid(ctx, framePose, width, height, mode) {
    if (mode === 'depth') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    } else {
      // Dark cinematic cyclorama gradient tilted gently by camera pitch & roll
      var grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0.0, '#05070C');
      grad.addColorStop(0.50, '#0C1426');
      grad.addColorStop(0.72, '#14223D');
      grad.addColorStop(1.0, '#07090F');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle horizon glow behind the skyline
      var horizonProj = M.projectPoint3D(
        [framePose.position[0] + framePose.forward[0] * 40, 0.0, framePose.position[2] + framePose.forward[2] * 40],
        framePose,
        width,
        height
      );
      if (horizonProj.visible) {
        var hy = clamp(horizonProj.v, -height * 0.4, height * 1.4);
        var rg = ctx.createRadialGradient(width * 0.5, hy, 10, width * 0.5, hy, Math.max(width, height) * 0.62);
        rg.addColorStop(0, 'rgba(0, 71, 255, 0.24)');
        rg.addColorStop(0.5, 'rgba(0, 71, 255, 0.06)');
        rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, width, height);
      }
    }

    // Studio ground plane tiles (-16..+16 in X, -22..+8 in Z)
    var gridStep = 1.0;
    var xMin = -16;
    var xMax = 16;
    var zMin = -21;
    var zMax = 7;

    if (mode === 'depth') {
      // Draw fine floor depth bands so ControlNet sees a smooth real metric ground plane
      for (var gz = zMin; gz < zMax; gz += 0.75) {
        for (var gx = xMin; gx < xMax; gx += 1.5) {
          var corners = [
            M.projectPoint3D([gx, 0.0, gz], framePose, width, height),
            M.projectPoint3D([gx + 1.5, 0.0, gz], framePose, width, height),
            M.projectPoint3D([gx + 1.5, 0.0, gz + 0.75], framePose, width, height),
            M.projectPoint3D([gx, 0.0, gz + 0.75], framePose, width, height)
          ];
          var vis = true;
          var zSum = 0;
          for (var c = 0; c < 4; c++) {
            if (!corners[c].visible) {
              vis = false;
              break;
            }
            zSum += corners[c].zc;
          }
          if (!vis) {
            continue;
          }
          var avgZ = zSum * 0.25;
          var gray = depthToGray(avgZ);
          ctx.fillStyle = 'rgb(' + gray + ',' + gray + ',' + gray + ')';
          ctx.beginPath();
          ctx.moveTo(corners[0].u, corners[0].v);
          ctx.lineTo(corners[1].u, corners[1].v);
          ctx.lineTo(corners[2].u, corners[2].v);
          ctx.lineTo(corners[3].u, corners[3].v);
          ctx.closePath();
          ctx.fill();
        }
      }
      return;
    }

    // RGB studio checkered floor + meter grid lines
    for (var tz = zMin; tz < zMax; tz += gridStep) {
      for (var tx = xMin; tx < xMax; tx += gridStep) {
        var pts = [
          M.projectPoint3D([tx, 0.0, tz], framePose, width, height),
          M.projectPoint3D([tx + gridStep, 0.0, tz], framePose, width, height),
          M.projectPoint3D([tx + gridStep, 0.0, tz + gridStep], framePose, width, height),
          M.projectPoint3D([tx, 0.0, tz + gridStep], framePose, width, height)
        ];
        if (!pts[0].visible || !pts[1].visible || !pts[2].visible || !pts[3].visible) {
          continue;
        }
        var zAvg = 0.25 * (pts[0].zc + pts[1].zc + pts[2].zc + pts[3].zc);
        var fade = clamp(1.0 - (zAvg - 4.0) / 28.0, 0.14, 1.0);
        var isAlt = (Math.floor(tx) + Math.floor(tz)) & 1;
        var baseShade = isAlt ? 19 : 12;
        ctx.fillStyle = 'rgba(' + Math.round(baseShade * 0.9) + ',' + Math.round(baseShade * 1.1) + ',' + Math.round(baseShade * 1.65) + ',' + (0.95 * fade) + ')';
        ctx.beginPath();
        ctx.moveTo(pts[0].u, pts[0].v);
        ctx.lineTo(pts[1].u, pts[1].v);
        ctx.lineTo(pts[2].u, pts[2].v);
        ctx.lineTo(pts[3].u, pts[3].v);
        ctx.closePath();
        ctx.fill();

        var isMajor = (tx % 5 === 0) || (tz % 5 === 0);
        ctx.strokeStyle = isMajor
          ? 'rgba(0, 115, 255, ' + (0.34 * fade) + ')'
          : 'rgba(130, 165, 220, ' + (0.10 * fade) + ')';
        ctx.lineWidth = isMajor ? 1.2 : 0.7;
        ctx.stroke();
      }
    }

    // Centerline optical guide strip along X=0
    var pNear = M.projectPoint3D([0.0, 0.005, 5.5], framePose, width, height);
    var pFar = M.projectPoint3D([0.0, 0.005, -18.0], framePose, width, height);
    if (pNear.visible && pFar.visible) {
      ctx.strokeStyle = 'rgba(0, 230, 118, 0.36)';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(pNear.u, pNear.v);
      ctx.lineTo(pFar.u, pFar.v);
      ctx.stroke();
    }
  }

  function drawCustomSubjectBillboard(ctx, customImg, framePose, width, height, mode) {
    if (!customImg) {
      return;
    }
    var imgW = customImg.naturalWidth || customImg.width || 1;
    var imgH = customImg.naturalHeight || customImg.height || 1;
    var subjH = 1.44; // Sits neatly on pedestal top y=0.36 -> y=1.80 (EXACT 1.80m!)
    var subjW = subjH * (imgW / Math.max(imgH, 1));
    if (subjW > 1.8) {
      subjW = 1.8;
      subjH = subjW * (imgH / Math.max(imgW, 1));
    }
    var halfW = subjW * 0.5;
    var yBot = 0.36;
    var yTop = yBot + subjH;

    // Gentle camera-facing billboard only when orbit angle > 35 deg so side-angles keep visibility
    var camAz = Math.atan2(framePose.position[0], framePose.position[2]);
    var maxBillboard = Math.abs(camAz) > 0.6 ? camAz : camAz * 0.25;
    var cosA = Math.cos(maxBillboard);
    var sinA = Math.sin(maxBillboard);

    var pBL = M.projectPoint3D([-halfW * cosA, yBot, halfW * sinA], framePose, width, height);
    var pBR = M.projectPoint3D([halfW * cosA, yBot, -halfW * sinA], framePose, width, height);
    var pTL = M.projectPoint3D([-halfW * cosA, yTop, halfW * sinA], framePose, width, height);
    var pTR = M.projectPoint3D([halfW * cosA, yTop, -halfW * sinA], framePose, width, height);

    if (!pBL.visible || !pBR.visible || !pTL.visible || !pTR.visible) {
      return;
    }

    var minX = Math.min(pTL.u, pBL.u);
    var maxX = Math.max(pTR.u, pBR.u);
    var minY = Math.min(pTL.v, pTR.v);
    var maxY = Math.max(pBL.v, pBR.v);
    var drawW = Math.max(4, maxX - minX);
    var drawH = Math.max(4, maxY - minY);
    var avgZ = 0.25 * (pBL.zc + pBR.zc + pTL.zc + pTR.zc);

    if (mode === 'depth') {
      var gray = depthToGray(avgZ);
      ctx.save();
      ctx.fillStyle = 'rgb(' + gray + ',' + gray + ',' + gray + ')';
      ctx.beginPath();
      ctx.moveTo(pTL.u, pTL.v);
      ctx.lineTo(pTR.u, pTR.v);
      ctx.lineTo(pBR.u, pBR.v);
      ctx.lineTo(pBL.u, pBL.v);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // RGB crisp framed 2.5D card seated at z = 0 (supports Dutch tilt rotation cleanly)
    var midTopX = 0.5 * (pTL.u + pTR.u);
    var midTopY = 0.5 * (pTL.v + pTR.v);
    var midBotX = 0.5 * (pBL.u + pBR.u);
    var midBotY = 0.5 * (pBL.v + pBR.v);
    var centerX = 0.5 * (midTopX + midBotX);
    var centerY = 0.5 * (midTopY + midBotY);
    var cardW = Math.max(4, Math.hypot(pTR.u - pTL.u, pTR.v - pTL.v));
    var cardH = Math.max(4, Math.hypot(midBotX - midTopX, midBotY - midTopY));
    var rotRad = Math.atan2(pTR.v - pTL.v, pTR.u - pTL.u);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pTL.u, pTL.v);
    ctx.lineTo(pTR.u, pTR.v);
    ctx.lineTo(pBR.u, pBR.v);
    ctx.lineTo(pBL.u, pBL.v);
    ctx.closePath();
    ctx.clip();
    ctx.translate(centerX, centerY);
    ctx.rotate(rotRad);
    ctx.drawImage(customImg, -cardW * 0.5, -cardH * 0.5, cardW, cardH);
    ctx.restore();

    ctx.strokeStyle = 'rgba(0, 230, 118, 0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pTL.u, pTL.v);
    ctx.lineTo(pTR.u, pTR.v);
    ctx.lineTo(pBR.u, pBR.v);
    ctx.lineTo(pBL.u, pBL.v);
    ctx.closePath();
    ctx.stroke();
  }

  function renderStagePass(ctx, framePose, width, height, mode, customImg, showHud, presetMeta) {
    drawSkyAndGroundGrid(ctx, framePose, width, height, mode);

    var polys = buildStageGeometry(!!customImg);
    var drawList = [];

    for (var i = 0; i < polys.length; i++) {
      var poly = polys[i];
      var projected = [];
      var zSum = 0.0;
      var zMax = -1e9;
      var allVisible = true;

      for (var k = 0; k < poly.pts.length; k++) {
        var pr = M.projectPoint3D(poly.pts[k], framePose, width, height);
        if (!pr.visible || pr.zc < 0.15) {
          allVisible = false;
          break;
        }
        projected.push(pr);
        zSum += pr.zc;
        if (pr.zc > zMax) {
          zMax = pr.zc;
        }
      }
      if (!allVisible) {
        continue;
      }

      // Rough backface culling using camera-to-face-center vector
      var cx = 0, cy = 0, cz = 0;
      for (var m = 0; m < poly.pts.length; m++) {
        cx += poly.pts[m][0];
        cy += poly.pts[m][1];
        cz += poly.pts[m][2];
      }
      var inv = 1.0 / poly.pts.length;
      cx *= inv; cy *= inv; cz *= inv;
      var toCam = sub3(framePose.position, [cx, cy, cz]);
      if (!poly.flatUnlit && dot3(poly.n, toCam) < -0.05) {
        continue;
      }

      // Skip emissive decorative strips in depth pass so depth stays optically pure
      if (mode === 'depth' && poly.flatUnlit) {
        continue;
      }

      var avgDepth = zSum * inv;
      // Add tiny bias so hero stays cleanly ordered with pedestal
      drawList.push({
        poly: poly,
        projected: projected,
        depth: avgDepth + (poly.layer === 'skyline' ? 0.25 : 0.0)
      });
    }

    // Painter's algorithm: far-to-near
    drawList.sort(function (a, b) {
      return b.depth - a.depth;
    });

    var customInserted = false;
    var heroZ = M.projectPoint3D([0.0, 1.0, 0.0], framePose, width, height).zc;

    for (var d = 0; d < drawList.length; d++) {
      var item = drawList[d];
      if (customImg && !customInserted && item.depth < heroZ) {
        drawCustomSubjectBillboard(ctx, customImg, framePose, width, height, mode);
        customInserted = true;
      }

      var pp = item.projected;
      ctx.beginPath();
      ctx.moveTo(pp[0].u, pp[0].v);
      for (var q = 1; q < pp.length; q++) {
        ctx.lineTo(pp[q].u, pp[q].v);
      }
      ctx.closePath();

      if (mode === 'depth') {
        var g = depthToGray(item.depth);
        ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + g + ')';
        ctx.fill();
      } else {
        var fillStr;
        if (item.poly.flatUnlit) {
          fillStr = shadeHex(item.poly.color, 1.0, item.poly.emissive);
        } else {
          var ndl = Math.max(0.0, dot3(item.poly.n, KEY_LIGHT));
          var hemi = 0.42 + 0.16 * item.poly.n[1];
          var rim = 0.08 * Math.max(0.0, -item.poly.n[2]);
          var lit = hemi + ndl * 0.62 + rim;
          // Mild aerial perspective fog toward horizon cobalt
          var fogT = clamp((item.depth - 7.0) / 34.0, 0.0, 0.50);
          var base = item.poly.color;
          var r = clamp(Math.round(base[0] * lit * (1 - fogT) + 18 * fogT), 0, 255);
          var gg = clamp(Math.round(base[1] * lit * (1 - fogT) + 32 * fogT), 0, 255);
          var b = clamp(Math.round(base[2] * lit * (1 - fogT) + 64 * fogT), 0, 255);
          fillStr = 'rgb(' + r + ',' + gg + ',' + b + ')';
        }
        ctx.fillStyle = fillStr;
        ctx.fill();
        if (item.poly.stroke) {
          ctx.strokeStyle = item.poly.stroke;
          ctx.lineWidth = item.poly.layer === 'hero' ? 1.15 : 0.8;
          ctx.stroke();
        }
      }
    }

    if (customImg && !customInserted) {
      drawCustomSubjectBillboard(ctx, customImg, framePose, width, height, mode);
    }

    if (mode === 'rgb' && showHud) {
      drawCinemaHud(ctx, framePose, width, height, presetMeta);
    }
  }

  function drawCinemaHud(ctx, framePose, width, height, presetMeta) {
    var pad = Math.round(Math.min(width, height) * 0.045);

    // Subtle rule-of-thirds guides
    ctx.save();
    ctx.strokeStyle = 'rgba(235, 242, 255, 0.10)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    for (var i = 1; i <= 2; i++) {
      var x = (width * i) / 3;
      var y = (height * i) / 3;
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, height - pad);
      ctx.moveTo(pad, y);
      ctx.lineTo(width - pad, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Optical framing corner brackets
    var bLen = Math.round(Math.min(width, height) * 0.045);
    ctx.strokeStyle = 'rgba(0, 230, 118, 0.68)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // TL
    ctx.moveTo(pad, pad + bLen); ctx.lineTo(pad, pad); ctx.lineTo(pad + bLen, pad);
    // TR
    ctx.moveTo(width - pad - bLen, pad); ctx.lineTo(width - pad, pad); ctx.lineTo(width - pad, pad + bLen);
    // BL
    ctx.moveTo(pad, height - pad - bLen); ctx.lineTo(pad, height - pad); ctx.lineTo(pad + bLen, height - pad);
    // BR
    ctx.moveTo(width - pad - bLen, height - pad); ctx.lineTo(width - pad, height - pad); ctx.lineTo(width - pad, height - pad - bLen);
    ctx.stroke();

    // Subject center crosshair
    var heroCenter = M.projectPoint3D([0.0, 1.05, 0.0], framePose, width, height);
    if (heroCenter.visible) {
      ctx.strokeStyle = 'rgba(229, 255, 0, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(heroCenter.u - 10, heroCenter.v); ctx.lineTo(heroCenter.u + 10, heroCenter.v);
      ctx.moveTo(heroCenter.u, heroCenter.v - 10); ctx.lineTo(heroCenter.u, heroCenter.v + 10);
      ctx.stroke();
    }

    // Minimalist optical HUD pill (top-left & bottom-right)
    var fontSize = Math.max(11, Math.round(width * 0.0115));
    ctx.font = '600 ' + fontSize + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

    var topLabel = (presetMeta && presetMeta.tag ? presetMeta.tag + '  |  ' : '') +
      framePose.focalLengthMm.toFixed(1) + 'mm  ·  FOV ' +
      framePose.fovXDeg.toFixed(1) + '° x ' + framePose.fovYDeg.toFixed(1) + '°';
    var tw1 = ctx.measureText(topLabel).width;
    ctx.fillStyle = 'rgba(5, 7, 12, 0.84)';
    ctx.fillRect(pad + 10, pad + 10, tw1 + 24, fontSize + 14);
    ctx.fillStyle = '#EBF2FF';
    ctx.fillText(topLabel, pad + 22, pad + 17 + fontSize - 2);

    var botLabel = 'D ' + framePose.distanceM.toFixed(2) + 'm  ·  YAW ' +
      framePose.yawDeg.toFixed(1) + '°  ·  ROLL ' +
      framePose.rollDeg.toFixed(1) + '°  ·  F' + String(framePose.index + 1).padStart(3, '0');
    var tw2 = ctx.measureText(botLabel).width;
    ctx.fillStyle = 'rgba(5, 7, 12, 0.84)';
    ctx.fillRect(width - pad - tw2 - 34, height - pad - fontSize - 24, tw2 + 24, fontSize + 14);
    ctx.fillStyle = '#00E676';
    ctx.fillText(botLabel, width - pad - tw2 - 22, height - pad - 17);

    // Motion blur badge during active whip peak
    if (framePose.motionBlurPx >= 4.0) {
      var mbLabel = 'WHIP BLUR ' + Math.round(framePose.motionBlurPx) + 'px · ' +
        Math.round(framePose.angularVelocityDegPerSec) + '°/s';
      var tw3 = ctx.measureText(mbLabel).width;
      ctx.fillStyle = 'rgba(229, 255, 0, 0.90)';
      ctx.fillRect(width * 0.5 - (tw3 + 20) * 0.5, pad + 10, tw3 + 20, fontSize + 14);
      ctx.fillStyle = '#050507';
      ctx.fillText(mbLabel, width * 0.5 - tw3 * 0.5, pad + 17 + fontSize - 2);
    }

    ctx.restore();
  }

  function renderFrustumView(ctx, frames, activeIndex, width, height, frustumAspect) {
    ctx.fillStyle = '#07090F';
    ctx.fillRect(0, 0, width, height);

    // Isometric engineering camera looking at stage & full trajectory envelope
    var minX = -6, maxX = 6, minZ = -10, maxZ = 8;
    for (var i = 0; i < frames.length; i++) {
      var p = frames[i].position;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    var isoPos = [11.5, 9.5, 13.5];
    var isoTarget = [0.0, 0.9, -1.0];
    var isoBasis = M.buildLookAtOpenCV(isoPos, isoTarget, 0.0);
    var isoFrame = {
      position: isoPos,
      right: isoBasis.right,
      down: isoBasis.down,
      forward: isoBasis.forward,
      focalLengthMm: 28.0
    };

    function proj(pt) {
      return M.projectPoint3D(pt, isoFrame, width, height);
    }

    // Floor engineering grid
    ctx.lineWidth = 1;
    for (var gx = -12; gx <= 12; gx += 2) {
      var a = proj([gx, 0, -20]);
      var b = proj([gx, 0, 14]);
      if (a.visible && b.visible) {
        ctx.strokeStyle = gx === 0 ? 'rgba(0,115,255,0.45)' : 'rgba(90,120,170,0.14)';
        ctx.beginPath();
        ctx.moveTo(a.u, a.v);
        ctx.lineTo(b.u, b.v);
        ctx.stroke();
      }
    }
    for (var gz = -20; gz <= 14; gz += 2) {
      var c = proj([-12, 0, gz]);
      var d = proj([12, 0, gz]);
      if (c.visible && d.visible) {
        ctx.strokeStyle = gz === 0 ? 'rgba(0,230,118,0.45)' : 'rgba(90,120,170,0.14)';
        ctx.beginPath();
        ctx.moveTo(c.u, c.v);
        ctx.lineTo(d.u, d.v);
        ctx.stroke();
      }
    }

    // Draw stage silhouette markers (hero box, fg columns, mid portal, backwall)
    function drawWireBox(cx, y0, cz, sx, sy, sz, strokeColor, lw) {
      var hx = sx * 0.5, hz = sz * 0.5;
      var corners = [
        [cx - hx, y0, cz - hz], [cx + hx, y0, cz - hz],
        [cx + hx, y0, cz + hz], [cx - hx, y0, cz + hz],
        [cx - hx, y0 + sy, cz - hz], [cx + hx, y0 + sy, cz - hz],
        [cx + hx, y0 + sy, cz + hz], [cx - hx, y0 + sy, cz + hz]
      ].map(proj);
      var edges = [
        [0,1],[1,2],[2,3],[3,0],
        [4,5],[5,6],[6,7],[7,4],
        [0,4],[1,5],[2,6],[3,7]
      ];
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lw || 1.2;
      ctx.beginPath();
      for (var e = 0; e < edges.length; e++) {
        var p0 = corners[edges[e][0]];
        var p1 = corners[edges[e][1]];
        if (p0.visible && p1.visible) {
          ctx.moveTo(p0.u, p0.v);
          ctx.lineTo(p1.u, p1.v);
        }
      }
      ctx.stroke();
    }

    drawWireBox(0, 0, M.BACKWALL_Z, 12.0, 4.8, 0.4, 'rgba(90,130,220,0.32)', 1);
    drawWireBox(-2.05, 0, M.MID_PORTAL_Z, 0.36, 3.0, 0.4, 'rgba(130,170,240,0.40)', 1);
    drawWireBox(2.05, 0, M.MID_PORTAL_Z, 0.36, 3.0, 0.4, 'rgba(130,170,240,0.40)', 1);
    drawWireBox(-1.20, 0, M.FG_COLUMN_Z, 0.24, 3.2, 0.24, 'rgba(190,210,255,0.50)', 1.2);
    drawWireBox(1.20, 0, M.FG_COLUMN_Z, 0.24, 3.2, 0.24, 'rgba(190,210,255,0.50)', 1.2);
    drawWireBox(0, 0, 0, 0.68, 1.8, 0.56, 'rgba(255,255,255,0.88)', 2.0);

    // Trajectory spline path
    ctx.strokeStyle = '#0047FF';
    ctx.lineWidth = 3.0;
    ctx.beginPath();
    for (var s = 0; s < frames.length; s++) {
      var tp = proj(frames[s].position);
      if (!tp.visible) continue;
      if (s === 0) ctx.moveTo(tp.u, tp.v);
      else ctx.lineTo(tp.u, tp.v);
    }
    ctx.stroke();

    // Keyframe frustum pyramids
    function drawFrustum(fr, color, scaleDepth, lw) {
      var origin = fr.position;
      var activeAspect = frustumAspect || (width / Math.max(height, 1));
      var halfAngleH = Math.atan(M.SENSOR_WIDTH_MM / (2 * fr.focalLengthMm));
      var halfAngleV = Math.atan((M.SENSOR_WIDTH_MM / activeAspect) / (2 * fr.focalLengthMm));
      var hw = Math.tan(halfAngleH) * scaleDepth;
      var hh = Math.tan(halfAngleV) * scaleDepth;

      function corner(sx, sy) {
        return [
          origin[0] + fr.forward[0] * scaleDepth + fr.right[0] * sx + fr.down[0] * sy,
          origin[1] + fr.forward[1] * scaleDepth + fr.right[1] * sx + fr.down[1] * sy,
          origin[2] + fr.forward[2] * scaleDepth + fr.right[2] * sx + fr.down[2] * sy
        ];
      }

      var p0 = proj(origin);
      var c0 = proj(corner(-hw, -hh));
      var c1 = proj(corner(hw, -hh));
      var c2 = proj(corner(hw, hh));
      var c3 = proj(corner(-hw, hh));
      var pAim = proj([
        origin[0] + fr.forward[0] * (scaleDepth * 1.9),
        origin[1] + fr.forward[1] * (scaleDepth * 1.9),
        origin[2] + fr.forward[2] * (scaleDepth * 1.9)
      ]);
      if (!p0.visible || !c0.visible || !c1.visible || !c2.visible || !c3.visible) return;

      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p0.u, p0.v); ctx.lineTo(c0.u, c0.v);
      ctx.moveTo(p0.u, p0.v); ctx.lineTo(c1.u, c1.v);
      ctx.moveTo(p0.u, p0.v); ctx.lineTo(c2.u, c2.v);
      ctx.moveTo(p0.u, p0.v); ctx.lineTo(c3.u, c3.v);
      ctx.moveTo(c0.u, c0.v); ctx.lineTo(c1.u, c1.v);
      ctx.lineTo(c2.u, c2.v); ctx.lineTo(c3.u, c3.v);
      ctx.closePath();
      ctx.stroke();

      if (pAim.visible) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(p0.u, p0.v);
        ctx.lineTo(pAim.u, pAim.v);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(p0.u, p0.v, lw > 2 ? 5.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    var sampleCount = 5;
    for (var k = 0; k < sampleCount; k++) {
      var idx = Math.round((k / (sampleCount - 1)) * (frames.length - 1));
      var col = k === 0 ? '#00E676' : (k === sampleCount - 1 ? '#FF6B2C' : 'rgba(92,160,255,0.65)');
      drawFrustum(frames[idx], col, 0.85, 1.5);
    }
    var activeFrame = frames[clamp(activeIndex, 0, frames.length - 1)];
    drawFrustum(activeFrame, '#E5FF00', 1.15, 2.5);

    // Legend
    var fs = Math.max(11, Math.round(width * 0.012));
    ctx.font = '600 ' + fs + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(7,9,15,0.84)';
    ctx.fillRect(18, 18, 330, 86);
    ctx.strokeStyle = 'rgba(0,71,255,0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, 330, 86);

    ctx.fillStyle = '#00E676'; ctx.fillText('● START FRUSTUM (F001)', 32, 42);
    ctx.fillStyle = '#E5FF00'; ctx.fillText('● ACTIVE FRUSTUM (F' + String(activeFrame.index + 1).padStart(3, '0') + ')', 32, 64);
    ctx.fillStyle = '#FF6B2C'; ctx.fillText('● END FRUSTUM (F' + String(frames.length).padStart(3, '0') + ')', 32, 86);
  }

  function renderFrame(canvas, opts) {
    var width = opts.width || canvas.width;
    var height = opts.height || canvas.height;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    var ctx = canvas.getContext('2d');
    var mode = opts.mode || 'rgb';
    var showHud = opts.showHud !== false;
    var frames = opts.frames || [];
    var activeIndex = clamp(opts.activeIndex || 0, 0, Math.max(0, frames.length - 1));
    var framePose = opts.framePose || frames[activeIndex];
    var customImg = opts.customImage || null;
    var presetMeta = opts.presetMeta || null;

    if (mode === 'frustum') {
      renderFrustumView(ctx, frames, activeIndex, width, height, opts.aspectRatio || (width / Math.max(height, 1)));
      return;
    }

    var blurPx = (mode === 'rgb' && framePose && framePose.motionBlurPx) ? Math.min(framePose.motionBlurPx, 128) : 0;
    if (blurPx > 2.0) {
      // Offscreen clean pass -> directional horizontal motion blur kernel calibrated to angular velocity
      var off = document.createElement('canvas');
      off.width = width;
      off.height = height;
      var octx = off.getContext('2d');
      renderStagePass(octx, framePose, width, height, 'rgb', customImg, false, presetMeta);

      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      var taps = 13;
      var halfSpan = blurPx * 0.5;
      var weightSum = 0.0;
      var weights = [];
      for (var t = 0; t < taps; t++) {
        var u = taps > 1 ? (t / (taps - 1)) * 2.0 - 1.0 : 0.0;
        var w = Math.exp(-u * u * 1.4);
        weights.push(w);
        weightSum += w;
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var k = 0; k < taps; k++) {
        var frac = taps > 1 ? (k / (taps - 1)) * 2.0 - 1.0 : 0.0;
        var shiftX = frac * halfSpan;
        ctx.globalAlpha = weights[k] / weightSum;
        ctx.drawImage(off, shiftX, 0);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;
      ctx.restore();

      if (showHud) {
        drawCinemaHud(ctx, framePose, width, height, presetMeta);
      }
      return;
    }

    renderStagePass(ctx, framePose, width, height, mode, customImg, showHud, presetMeta);
  }

  return {
    DEPTH_NEAR_M: DEPTH_NEAR_M,
    DEPTH_FAR_M: DEPTH_FAR_M,
    depthToGray: depthToGray,
    renderFrame: renderFrame
  };
}));
