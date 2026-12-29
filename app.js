/* Dolly24-Kinetic — Interactive Browser Controller & Instant Universal Pack Exporter */
(function () {
  'use strict';

  // Set to your external Google Form, Tally, or itch.io community URL before upload.
  var WAITLIST_URL = '';

  var M = window.Dolly24Math;
  var R = window.Dolly24Renderer;
  var Z = window.Dolly24Zip;
  var T = window.Dolly24Templates;

  var state = {
    preset: M.PRESETS[0].id,
    mode: 'rgb',
    aspect: '16:9',
    fps: 24,
    durationSec: 3.0,
    startFocalMm: 28.0,
    endFocalMm: 85.0,
    angleDeg: 0.0,
    intensity: 1.0,
    playing: true,
    activeFrame: 0,
    frames: [],
    trajMeta: null,
    drift: null,
    customImage: null,
    customImageName: '',
    sessionExports: 0
  };

  var el = {
    presetList: document.getElementById('preset-list'),
    aspect: document.getElementById('ctrl-aspect'),
    fps: document.getElementById('ctrl-fps'),
    duration: document.getElementById('ctrl-duration'),
    focalStart: document.getElementById('ctrl-focal-start'),
    focalEnd: document.getElementById('ctrl-focal-end'),
    angle: document.getElementById('ctrl-angle'),
    intensity: document.getElementById('ctrl-intensity'),
    scrubber: document.getElementById('ctrl-scrubber'),
    btnPlay: document.getElementById('btn-play'),
    btnExport: document.getElementById('btn-export-zip'),
    refInput: document.getElementById('ref-image-input'),
    btnClearImg: document.getElementById('btn-clear-image'),
    refStatus: document.getElementById('ref-image-status'),
    canvas: document.getElementById('stage-canvas'),
    toast: document.getElementById('export-toast'),
    summary: document.getElementById('preset-summary'),
    so3Badge: document.getElementById('so3-badge'),
    exportBadge: document.getElementById('session-export-badge'),
    lblAngle: document.getElementById('lbl-angle'),
    valDuration: document.getElementById('val-duration'),
    valFocalStart: document.getElementById('val-focal-start'),
    valFocalEnd: document.getElementById('val-focal-end'),
    valAngle: document.getElementById('val-angle'),
    valIntensity: document.getElementById('val-intensity'),
    valFrame: document.getElementById('val-frame'),
    metricDriftTitle: document.getElementById('metric-drift-title'),
    metricDrift: document.getElementById('metric-drift'),
    metricParallax: document.getElementById('metric-parallax'),
    metricVel: document.getElementById('metric-vel'),
    metricLens: document.getElementById('metric-lens'),
    metricDet: document.getElementById('metric-det'),
    btnCopyPresetNote: document.getElementById('btn-copy-preset-note'),
    waitlistLink: document.getElementById('btn-waitlist-link'),
    waitlistDisabled: document.getElementById('btn-waitlist-disabled'),
    waitlistFeedback: document.getElementById('waitlist-feedback')
  };

  var toastTimer = null;
  var rafId = null;
  var lastTickMs = 0;
  var playAccumSec = 0;

  function showToast(msg, durationMs) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      el.toast.hidden = true;
    }, durationMs || 3200);
  }

  function renderPresetCards() {
    el.presetList.innerHTML = '';
    for (var i = 0; i < M.PRESETS.length; i++) {
      var p = M.PRESETS[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-card' + (state.preset === p.id ? ' active' : '');
      btn.setAttribute('data-preset', p.id);
      btn.innerHTML =
        '<div class="preset-card-top">' +
        '<span class="preset-name">' + p.label + '</span>' +
        '<span class="preset-tag">' + p.tag + '</span>' +
        '</div>' +
        '<p class="preset-desc">' + p.shortDesc + '</p>';
      btn.addEventListener('click', (function (presetId) {
        return function () {
          applyPresetDefaults(presetId);
        };
      })(p.id));
      el.presetList.appendChild(btn);
    }
  }

  function applyPresetDefaults(presetId) {
    var p = M.getPreset(presetId);
    state.preset = p.id;
    state.durationSec = p.defaultDurationSec;
    state.fps = p.defaultFps;
    state.startFocalMm = p.defaultStartFocalMm;
    state.endFocalMm = p.defaultEndFocalMm;
    state.angleDeg = p.defaultAngleDeg;
    state.intensity = p.defaultIntensity;
    state.activeFrame = p.id === 'whip_pan_match_cut' ? 0 : 0;
    playAccumSec = 0;

    el.duration.value = String(state.durationSec);
    el.fps.value = String(state.fps);
    el.focalStart.value = String(state.startFocalMm);
    el.focalEnd.value = String(state.endFocalMm);
    el.angle.min = String(p.angleMin);
    el.angle.max = String(p.angleMax);
    el.angle.step = String(p.angleStep);
    el.angle.value = String(state.angleDeg);
    el.angle.disabled = p.angleMin === p.angleMax;
    el.lblAngle.textContent = p.angleLabel;
    el.intensity.value = String(state.intensity);

    var cards = el.presetList.querySelectorAll('.preset-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle('active', cards[i].getAttribute('data-preset') === p.id);
    }

    recomputeTrajectory();
    drawCurrent();
  }

  function currentParams() {
    return M.normalizeParams({
      preset: state.preset,
      aspect: state.aspect,
      fps: state.fps,
      durationSec: state.durationSec,
      startFocalMm: state.startFocalMm,
      endFocalMm: state.endFocalMm,
      angleDeg: state.angleDeg,
      intensity: state.intensity
    });
  }

  function recomputeTrajectory() {
    var params = currentParams();
    state.frames = M.generateTrajectory(params);
    state.drift = M.computeVertigoScaleDrift(params, state.frames);
    state.trajMeta = M.buildCameraTrajJson(params, state.frames);

    var maxIdx = Math.max(0, state.frames.length - 1);
    if (state.activeFrame > maxIdx) {
      state.activeFrame = maxIdx;
    }
    el.scrubber.max = String(maxIdx);
    el.scrubber.value = String(state.activeFrame);

    updateLabelsAndMetrics(params);
  }

  function updateLabelsAndMetrics(params) {
    var p = M.getPreset(params.preset);
    el.valDuration.textContent = params.durationSec.toFixed(1) + 's';
    el.valFocalStart.textContent = Math.round(params.startFocalMm) + 'mm';
    el.valFocalEnd.textContent = Math.round(params.endFocalMm) + 'mm';
    el.valAngle.textContent = Math.round(params.angleDeg) + '°';
    el.valIntensity.textContent = params.intensity.toFixed(2) + '×';

    el.summary.textContent = p.label + ' · ' + Math.round(params.startFocalMm) + 'mm → ' +
      Math.round(params.endFocalMm) + 'mm · ' + params.fps + 'fps';

    var v = state.trajMeta.verification;
    var firstFrame = state.frames[0];
    var lastFrame = state.frames[state.frames.length - 1] || firstFrame;
    if (params.preset === 'vertigo_dolly_zoom') {
      el.metricDriftTitle.textContent = 'Vertigo Drift';
      el.metricDrift.textContent = v.subject_scale_max_drift_pct.toFixed(2) + '%';
      el.metricDrift.className = 'metric-val' + (v.subject_scale_max_drift_pct < 0.5 ? ' ok' : '');
    } else if (params.preset === 'whip_pan_match_cut') {
      var yawSweep = Math.abs(lastFrame.yawDeg - firstFrame.yawDeg);
      el.metricDriftTitle.textContent = 'Yaw Sweep';
      el.metricDrift.textContent = yawSweep.toFixed(1) + '°';
      el.metricDrift.className = 'metric-val ok';
    } else if (params.preset === 'bullet_time_orbit') {
      var orbitArc = Math.abs(lastFrame.yawDeg - firstFrame.yawDeg);
      el.metricDriftTitle.textContent = 'Orbit Arc';
      el.metricDrift.textContent = orbitArc.toFixed(1) + '°';
      el.metricDrift.className = 'metric-val ok';
    } else if (params.preset === 'dutch_tilt_crane_drop') {
      var craneDeltaY = lastFrame.position[1] - firstFrame.position[1];
      el.metricDriftTitle.textContent = 'Crane Drop';
      el.metricDrift.textContent = (craneDeltaY >= 0 ? '+' : '') + craneDeltaY.toFixed(2) + 'm';
      el.metricDrift.className = 'metric-val' + (craneDeltaY < 0 ? ' ok' : '');
    } else {
      var maxDisp = 0.0;
      for (var fi = 0; fi < state.frames.length; fi++) {
        var fp = state.frames[fi].position;
        var dx = fp[0] - firstFrame.position[0];
        var dy = fp[1] - firstFrame.position[1];
        var dz = fp[2] - firstFrame.position[2];
        var disp = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (disp > maxDisp) {
          maxDisp = disp;
        }
      }
      el.metricDriftTitle.textContent = 'Max Drift';
      el.metricDrift.textContent = maxDisp.toFixed(3) + 'm';
      el.metricDrift.className = 'metric-val' + (maxDisp < 0.001 ? ' ok' : '');
    }
    el.metricParallax.textContent = v.background_parallax_ratio.toFixed(2) + '×';
    el.metricVel.textContent = v.peak_angular_velocity_deg_s.toFixed(1) + '°/s';

    var active = state.frames[state.activeFrame] || state.frames[0];
    el.metricLens.textContent = active.focalLengthMm.toFixed(1) + 'mm';
    el.metricDet.textContent = active.detR.toFixed(6);

    el.valFrame.textContent = 'F' + String(active.index + 1).padStart(3, '0') + ' / ' +
      String(state.frames.length).padStart(3, '0') + ' · ' + active.timeSec.toFixed(2) + 's';
  }

  function getPreviewSize(params) {
    // Keep preview crisp while fitting comfortably on itch.io & 1280x720 screens
    if (params.aspect === '9:16') {
      return { width: 486, height: 864 };
    }
    if (params.aspect === '1:1') {
      return { width: 720, height: 720 };
    }
    return { width: 960, height: 540 };
  }

  function drawCurrent() {
    var params = currentParams();
    var p = M.getPreset(params.preset);
    var preview = getPreviewSize(params);
    R.renderFrame(el.canvas, {
      mode: state.mode,
      frames: state.frames,
      activeIndex: state.activeFrame,
      width: preview.width,
      height: preview.height,
      customImage: state.customImage,
      showHud: true,
      presetMeta: p
    });
    updateLabelsAndMetrics(params);
  }

  function canvasToPngBytes(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (!blob) {
            reject(new Error('Failed to encode PNG blob'));
            return;
          }
          blob.arrayBuffer().then(function (ab) {
            resolve(new Uint8Array(ab));
          }, reject);
        }, 'image/png');
      } else {
        var b64 = canvas.toDataURL('image/png').split(',')[1];
        var bin = atob(b64);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) {
          arr[i] = bin.charCodeAt(i);
        }
        resolve(arr);
      }
    });
  }

  function exportUniversalPack() {
    var params = currentParams();
    var frames = state.frames;
    var traj = state.trajMeta;
    var presetMeta = M.getPreset(params.preset);

    el.btnExport.disabled = true;
    el.btnExport.textContent = 'Building Pack...';

    var kfW = params.width;
    var kfH = params.height;
    // Control-ready clean depth sequence size keeps browser export instant (< 1.5s)
    var seqScale = kfW > kfH ? 640 / kfW : (kfH > kfW ? 640 / kfH : 512 / kfW);
    var seqW = Math.round(kfW * seqScale);
    var seqH = Math.round(kfH * seqScale);

    var offKf = document.createElement('canvas');
    offKf.width = kfW;
    offKf.height = kfH;

    var offSeq = document.createElement('canvas');
    offSeq.width = seqW;
    offSeq.height = seqH;

    var firstIdx = 0;
    var midIdx = Math.floor((frames.length - 1) * 0.5);
    var lastIdx = frames.length - 1;
    var sampleIndices = M.getSampleIndices(frames.length, 25);

    var entries = [];

    function captureKeyframe(name, frameIdx, mode) {
      R.renderFrame(offKf, {
        mode: mode,
        frames: frames,
        activeIndex: frameIdx,
        width: kfW,
        height: kfH,
        customImage: state.customImage,
        showHud: false,
        presetMeta: presetMeta
      });
      return canvasToPngBytes(offKf).then(function (bytes) {
        entries.push({ name: name, data: bytes });
      });
    }

    function captureSeqFrame(seqPos, frameIdx) {
      R.renderFrame(offSeq, {
        mode: 'depth',
        frames: frames,
        activeIndex: frameIdx,
        width: seqW,
        height: seqH,
        customImage: state.customImage,
        showHud: false,
        presetMeta: presetMeta
      });
      var num = String(seqPos + 1).padStart(4, '0');
      return canvasToPngBytes(offSeq).then(function (bytes) {
        entries.push({ name: 'depth_sequence/frame_' + num + '.png', data: bytes });
      });
    }

    var chain = Promise.resolve()
      .then(function () { return captureKeyframe('keyframes/first_frame_rgb.png', firstIdx, 'rgb'); })
      .then(function () { return captureKeyframe('keyframes/mid_frame_rgb.png', midIdx, 'rgb'); })
      .then(function () { return captureKeyframe('keyframes/last_frame_rgb.png', lastIdx, 'rgb'); })
      .then(function () { return captureKeyframe('keyframes/first_frame_depth.png', firstIdx, 'depth'); })
      .then(function () { return captureKeyframe('keyframes/mid_frame_depth.png', midIdx, 'depth'); })
      .then(function () { return captureKeyframe('keyframes/last_frame_depth.png', lastIdx, 'depth'); });

    for (var s = 0; s < sampleIndices.length; s++) {
      (function (seqPos, fIdx) {
        chain = chain.then(function () {
          return captureSeqFrame(seqPos, fIdx);
        });
      })(s, sampleIndices[s]);
    }

    chain.then(function () {
      var promptsObj = T.buildEnginePrompts(params, traj);
      var workflowObj = T.buildComfyUiWorkflow(params, promptsObj, sampleIndices.length);
      var readmeTxt = T.buildPackReadme(params);

      entries.push({ name: 'camera_traj_4x4.json', data: JSON.stringify(traj, null, 2) });
      entries.push({ name: 'comfyui_dolly24_flf2v_workflow.json', data: JSON.stringify(workflowObj, null, 2) });
      entries.push({ name: 'prompts_kling_wan_ltx_flow.txt', data: promptsObj.text });
      entries.push({ name: 'README.txt', data: readmeTxt });

      var zipBlob = Z.buildZipBlob(entries);
      var zipName = 'dolly24_' + params.preset + '_' + params.fps + 'fps.zip';
      var url = URL.createObjectURL(zipBlob);
      var a = document.createElement('a');
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);

      state.sessionExports += 1;
      el.exportBadge.textContent = 'Packs exported this session: ' + state.sessionExports;
      showToast('Exported ' + zipName + ' (' + entries.length + ' files · ' + Math.round(zipBlob.size / 1024) + ' KB)');
    }).catch(function (err) {
      showToast('Export error: ' + err.message, 4500);
    }).then(function () {
      el.btnExport.disabled = false;
      el.btnExport.textContent = 'Export Universal Pack (.zip)';
    });
  }

  function tick(nowMs) {
    if (!lastTickMs) {
      lastTickMs = nowMs;
    }
    var dt = Math.min((nowMs - lastTickMs) / 1000.0, 0.1);
    lastTickMs = nowMs;

    if (state.playing && state.frames.length > 1) {
      playAccumSec += dt;
      var frameDur = 1.0 / state.fps;
      if (playAccumSec >= frameDur) {
        var advance = Math.floor(playAccumSec / frameDur);
        playAccumSec -= advance * frameDur;
        state.activeFrame = (state.activeFrame + advance) % state.frames.length;
        el.scrubber.value = String(state.activeFrame);
        drawCurrent();
      }
    }
    rafId = window.requestAnimationFrame(tick);
  }

  function buildPresetCommentNote() {
    var params = currentParams();
    var p = M.getPreset(params.preset);
    var v = state.trajMeta ? state.trajMeta.verification : {};
    return 'Dolly24-Kinetic Early Pro interest — Preset: ' + p.label +
      ' (' + Math.round(params.startFocalMm) + 'mm -> ' + Math.round(params.endFocalMm) + 'mm, ' +
      params.fps + 'fps, ' + params.durationSec.toFixed(1) + 's, ' + params.aspect +
      ', BG parallax ' + (v.background_parallax_ratio !== undefined ? v.background_parallax_ratio.toFixed(2) + 'x' : 'n/a') +
      '). Interested in 16-bit EXR Depth, Multi-Shot Batch & 3D Stage Import.';
  }

  function copyTextFallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_err) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function setupWaitlistUi() {
    var trimmed = String(WAITLIST_URL || '').trim();
    var isValidExternal = /^https?:\/\//i.test(trimmed);
    if (isValidExternal) {
      el.waitlistLink.href = trimmed;
      el.waitlistLink.hidden = false;
      el.waitlistDisabled.hidden = true;
      el.waitlistFeedback.textContent = 'Opens the Early Pro Access waitlist in a new tab.';
      el.waitlistFeedback.className = 'waitlist-feedback ok';
    } else {
      el.waitlistLink.hidden = true;
      el.waitlistLink.removeAttribute('href');
      el.waitlistDisabled.hidden = false;
      el.waitlistFeedback.textContent = 'Free offline 35mm camera rig · Want 16-bit EXR depth or multi-shot batch queues? Drop a note via GitHub Issues or itch.io comments.';
      el.waitlistFeedback.className = 'waitlist-feedback';
    }
  }

  function wireEvents() {
    var tabs = document.querySelectorAll('.mode-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        var nextMode = this.getAttribute('data-mode');
        state.mode = nextMode;
        for (var j = 0; j < tabs.length; j++) {
          var isAct = tabs[j].getAttribute('data-mode') === nextMode;
          tabs[j].classList.toggle('active', isAct);
          tabs[j].setAttribute('aria-selected', isAct ? 'true' : 'false');
        }
        drawCurrent();
      });
    }

    el.aspect.addEventListener('change', function () {
      state.aspect = el.aspect.value;
      recomputeTrajectory();
      drawCurrent();
    });

    el.fps.addEventListener('change', function () {
      state.fps = Number(el.fps.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.duration.addEventListener('input', function () {
      state.durationSec = Number(el.duration.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.focalStart.addEventListener('input', function () {
      state.startFocalMm = Number(el.focalStart.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.focalEnd.addEventListener('input', function () {
      state.endFocalMm = Number(el.focalEnd.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.angle.addEventListener('input', function () {
      state.angleDeg = Number(el.angle.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.intensity.addEventListener('input', function () {
      state.intensity = Number(el.intensity.value);
      recomputeTrajectory();
      drawCurrent();
    });

    el.scrubber.addEventListener('input', function () {
      state.playing = false;
      el.btnPlay.textContent = 'PLAY';
      state.activeFrame = Number(el.scrubber.value);
      drawCurrent();
    });

    el.btnPlay.addEventListener('click', function () {
      state.playing = !state.playing;
      el.btnPlay.textContent = state.playing ? 'PAUSE' : 'PLAY';
    });

    el.btnExport.addEventListener('click', exportUniversalPack);

    el.refInput.addEventListener('change', function () {
      var file = el.refInput.files && el.refInput.files[0];
      if (!file) {
        return;
      }
      var reader = new FileReader();
      reader.onload = function (evt) {
        var img = new Image();
        img.onload = function () {
          state.customImage = img;
          state.customImageName = file.name;
          el.btnClearImg.disabled = false;
          el.refStatus.textContent = 'Active 2.5D plane: ' + file.name + ' (' + img.naturalWidth + '×' + img.naturalHeight + ')';
          drawCurrent();
        };
        img.src = evt.target.result;
      };
      reader.readAsDataURL(file);
    });

    el.btnClearImg.addEventListener('click', function () {
      state.customImage = null;
      state.customImageName = '';
      el.refInput.value = '';
      el.btnClearImg.disabled = true;
      el.refStatus.textContent = 'Using built-in 1.8m geometric studio figure (z = 0).';
      drawCurrent();
    });

    setupWaitlistUi();

    el.btnCopyPresetNote.addEventListener('click', function () {
      var note = buildPresetCommentNote();
      function onCopied() {
        el.waitlistFeedback.textContent = 'Copied preset note — paste it directly into the itch.io comments.';
        el.waitlistFeedback.className = 'waitlist-feedback ok';
        showToast('Copied preset note for itch.io comments');
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(note).then(onCopied, function () {
          if (copyTextFallback(note)) {
            onCopied();
          } else {
            showToast('Copy blocked — select note manually', 3500);
          }
        });
      } else if (copyTextFallback(note)) {
        onCopied();
      } else {
        showToast('Copy unavailable in this browser context', 3500);
      }
    });

    // Expose safe read/control hooks for deterministic inspection & automated QA
    window.Dolly24App = {
      setPreset: function (id, frameIdx) {
        applyPresetDefaults(id);
        if (typeof frameIdx === 'number') {
          state.playing = false;
          el.btnPlay.textContent = 'PLAY';
          state.activeFrame = Math.max(0, Math.min(state.frames.length - 1, frameIdx));
          el.scrubber.value = String(state.activeFrame);
          drawCurrent();
        }
      },
      setMode: function (mode) {
        var targetTab = document.querySelector('.mode-tab[data-mode="' + mode + '"]');
        if (targetTab) {
          targetTab.click();
        }
      },
      getState: function () {
        return {
          preset: state.preset,
          mode: state.mode,
          activeFrame: state.activeFrame,
          frameCount: state.frames.length,
          sessionExports: state.sessionExports,
          waitlistConfigured: /^https?:\/\//i.test(String(WAITLIST_URL || '').trim()),
          primaryMetricTitle: el.metricDriftTitle.textContent,
          primaryMetricValue: el.metricDrift.textContent,
          verification: state.trajMeta ? state.trajMeta.verification : null
        };
      }
    };
  }

  renderPresetCards();
  wireEvents();
  applyPresetDefaults('vertigo_dolly_zoom');
  rafId = window.requestAnimationFrame(tick);
  window.addEventListener('beforeunload', function () {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
    }
  });
})();
