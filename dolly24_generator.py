#!/usr/bin/env python3
"""Dolly24-Kinetic — Python CLI Mirror, Depth MP4 Renderer & Distribution Packager.

Matches camera_math.js exactly using pure Python standard library + Pillow (PIL).
Coordinate Convention (OpenCV / CamCtrl compatible, right-handed):
  World (W): +X right, +Y up, +Z toward viewer (foreground).
  Camera (C): +X_cam right, +Y_cam down, +Z_cam forward (optical axis).
"""

from __future__ import annotations

import argparse
import json
import math
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image, ImageChops, ImageDraw

SENSOR_WIDTH_MM = 36.0
SUBJECT_HEIGHT_M = 1.8
SUBJECT_BASE_Y = 0.0
SUBJECT_CENTER_Y = 0.9
FG_COLUMN_Z = 1.6
MID_PORTAL_Z = -3.0
BACKWALL_Z = -9.5
FAR_SKYLINE_Z = -20.0
DEPTH_NEAR_M = 1.0
DEPTH_FAR_M = 32.0
DEG_TO_RAD = math.pi / 180.0
RAD_TO_DEG = 180.0 / math.pi

PRESETS: List[Dict[str, Any]] = [
    {
        "id": "vertigo_dolly_zoom",
        "label": "Vertigo Dolly-Zoom",
        "defaultDurationSec": 3.0,
        "defaultFps": 24,
        "defaultAspect": "16:9",
        "defaultStartFocalMm": 28.0,
        "defaultEndFocalMm": 85.0,
        "defaultAngleDeg": 0.0,
        "defaultIntensity": 1.0,
        "baseDistanceM": 3.6,
    },
    {
        "id": "whip_pan_match_cut",
        "label": "Whip-Pan Match-Cut",
        "defaultDurationSec": 2.5,
        "defaultFps": 24,
        "defaultAspect": "16:9",
        "defaultStartFocalMm": 35.0,
        "defaultEndFocalMm": 35.0,
        "defaultAngleDeg": 120.0,
        "defaultIntensity": 1.0,
        "baseDistanceM": 3.8,
    },
    {
        "id": "bullet_time_orbit",
        "label": "Bullet-Time Orbit",
        "defaultDurationSec": 4.0,
        "defaultFps": 24,
        "defaultAspect": "16:9",
        "defaultStartFocalMm": 35.0,
        "defaultEndFocalMm": 35.0,
        "defaultAngleDeg": 180.0,
        "defaultIntensity": 0.35,
        "baseDistanceM": 4.4,
    },
    {
        "id": "dutch_tilt_crane_drop",
        "label": "Dutch-Tilt Crane Drop",
        "defaultDurationSec": 3.0,
        "defaultFps": 24,
        "defaultAspect": "16:9",
        "defaultStartFocalMm": 32.0,
        "defaultEndFocalMm": 42.0,
        "defaultAngleDeg": -18.0,
        "defaultIntensity": 1.0,
        "baseDistanceM": 4.6,
    },
    {
        "id": "locked_tripod_antidrift",
        "label": "Locked Tripod Anti-Drift",
        "defaultDurationSec": 3.0,
        "defaultFps": 24,
        "defaultAspect": "16:9",
        "defaultStartFocalMm": 50.0,
        "defaultEndFocalMm": 50.0,
        "defaultAngleDeg": 0.0,
        "defaultIntensity": 0.0,
        "baseDistanceM": 4.0,
    },
]

PRESET_MAP = {p["id"]: p for p in PRESETS}

ASPECT_RES = {
    "16:9": (1280, 720),
    "9:16": (720, 1280),
    "1:1": (1024, 1024),
}

HTML5_DIST_FILES = [
    "index.html",
    "style.css",
    "camera_math.js",
    "scene_renderer.js",
    "zip_writer.js",
    "workflow_templates.js",
    "app.js",
]

KEY_LIGHT = (0.52 / math.sqrt(0.52**2 + 0.72**2 + 0.46**2),
             0.72 / math.sqrt(0.52**2 + 0.72**2 + 0.46**2),
             0.46 / math.sqrt(0.52**2 + 0.72**2 + 0.46**2))


def clamp(v: float, lo: float, hi: float) -> float:
    return lo if v < lo else (hi if v > hi else v)


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def smootherstep(t: float) -> float:
    x = clamp(t, 0.0, 1.0)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def smootherstep_deriv(t: float) -> float:
    x = clamp(t, 0.0, 1.0)
    return 30.0 * x * x * (1.0 - x) * (1.0 - x)


def double_smootherstep(t: float) -> float:
    return smootherstep(smootherstep(t))


def double_smootherstep_deriv(t: float) -> float:
    s1 = smootherstep(t)
    return smootherstep_deriv(s1) * smootherstep_deriv(t)


def v3_sub(a: List[float], b: List[float]) -> List[float]:
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def v3_add(a: List[float], b: List[float]) -> List[float]:
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def v3_scale(a: List[float], s: float) -> List[float]:
    return [a[0] * s, a[1] * s, a[2] * s]


def v3_dot(a: List[float], b: List[float]) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def v3_cross(a: List[float], b: List[float]) -> List[float]:
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]


def v3_norm(a: List[float]) -> float:
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def v3_normalize(a: List[float]) -> List[float]:
    n = v3_norm(a)
    if n < 1e-12:
        return [0.0, 0.0, -1.0]
    return [a[0] / n, a[1] / n, a[2] / n]


def det_3x3(m: List[List[float]]) -> float:
    return (
        m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
    )


def ortho_error_3x3(r: List[List[float]]) -> float:
    max_err = 0.0
    for i in range(3):
        for j in range(3):
            dot = r[0][i] * r[0][j] + r[1][i] * r[1][j] + r[2][i] * r[2][j]
            expected = 1.0 if i == j else 0.0
            err = abs(dot - expected)
            if err > max_err:
                max_err = err
    return max_err


def build_look_at_opencv(cam_pos: List[float], target_pos: List[float], roll_deg: float) -> Dict[str, Any]:
    forward = v3_normalize(v3_sub(target_pos, cam_pos))
    world_up = [0.0, 1.0, 0.0]
    right_seed = v3_cross(forward, world_up)
    if v3_norm(right_seed) < 1e-8:
        right_seed = [1.0, 0.0, 0.0]
    right = v3_normalize(right_seed)
    down = v3_normalize(v3_cross(forward, right))

    roll_rad = roll_deg * DEG_TO_RAD
    if abs(roll_rad) > 1e-12:
        cr = math.cos(roll_rad)
        sr = math.sin(roll_rad)
        r_rolled = v3_add(v3_scale(right, cr), v3_scale(down, sr))
        d_rolled = v3_add(v3_scale(right, -sr), v3_scale(down, cr))
        right = v3_normalize(r_rolled)
        down = v3_normalize(v3_cross(forward, right))
        if v3_dot(down, d_rolled) < 0.0:
            down = v3_scale(down, -1.0)

    r_c2w = [
        [right[0], down[0], forward[0]],
        [right[1], down[1], forward[1]],
        [right[2], down[2], forward[2]],
    ]
    c2w = [
        [r_c2w[0][0], r_c2w[0][1], r_c2w[0][2], cam_pos[0]],
        [r_c2w[1][0], r_c2w[1][1], r_c2w[1][2], cam_pos[1]],
        [r_c2w[2][0], r_c2w[2][1], r_c2w[2][2], cam_pos[2]],
        [0.0, 0.0, 0.0, 1.0],
    ]
    r_w2c = [
        [r_c2w[0][0], r_c2w[1][0], r_c2w[2][0]],
        [r_c2w[0][1], r_c2w[1][1], r_c2w[2][1]],
        [r_c2w[0][2], r_c2w[1][2], r_c2w[2][2]],
    ]
    t_w2c = [
        -(r_w2c[0][0] * cam_pos[0] + r_w2c[0][1] * cam_pos[1] + r_w2c[0][2] * cam_pos[2]),
        -(r_w2c[1][0] * cam_pos[0] + r_w2c[1][1] * cam_pos[1] + r_w2c[1][2] * cam_pos[2]),
        -(r_w2c[2][0] * cam_pos[0] + r_w2c[2][1] * cam_pos[1] + r_w2c[2][2] * cam_pos[2]),
    ]
    w2c = [
        [r_w2c[0][0], r_w2c[0][1], r_w2c[0][2], t_w2c[0]],
        [r_w2c[1][0], r_w2c[1][1], r_w2c[1][2], t_w2c[1]],
        [r_w2c[2][0], r_w2c[2][1], r_w2c[2][2], t_w2c[2]],
        [0.0, 0.0, 0.0, 1.0],
    ]
    return {
        "right": right,
        "down": down,
        "forward": forward,
        "rC2W": r_c2w,
        "rW2C": r_w2c,
        "tW2C": t_w2c,
        "c2w": c2w,
        "w2c": w2c,
    }


def compute_intrinsics(focal_length_mm: float, width: int, height: int) -> Dict[str, Any]:
    aspect = width / height
    sensor_height_mm = SENSOR_WIDTH_MM / aspect
    fx = (focal_length_mm / SENSOR_WIDTH_MM) * width
    fy = fx
    cx = width * 0.5
    cy = height * 0.5
    fov_x_deg = 2.0 * math.atan(SENSOR_WIDTH_MM / (2.0 * focal_length_mm)) * RAD_TO_DEG
    fov_y_deg = 2.0 * math.atan(sensor_height_mm / (2.0 * focal_length_mm)) * RAD_TO_DEG
    k_mat = [[fx, 0.0, cx], [0.0, fy, cy], [0.0, 0.0, 1.0]]
    return {
        "focalLengthMm": focal_length_mm,
        "sensorWidthMm": SENSOR_WIDTH_MM,
        "sensorHeightMm": sensor_height_mm,
        "fx": fx,
        "fy": fy,
        "cx": cx,
        "cy": cy,
        "fovXDeg": fov_x_deg,
        "fovYDeg": fov_y_deg,
        "K": k_mat,
    }


def normalize_params(raw: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    p = raw or {}
    preset_id = p.get("preset", "vertigo_dolly_zoom")
    preset = PRESET_MAP.get(preset_id, PRESETS[0])
    aspect = p.get("aspect", "16:9")
    if aspect not in ASPECT_RES:
        aspect = "16:9"
    base_w, base_h = ASPECT_RES[aspect]
    width = int(p.get("width", base_w))
    height = int(p.get("height", base_h))
    duration_sec = clamp(float(p.get("durationSec", preset["defaultDurationSec"])), 1.0, 10.0)
    fps = int(clamp(round(float(p.get("fps", preset["defaultFps"]))), 8, 60))
    start_focal = clamp(float(p.get("startFocalMm", preset["defaultStartFocalMm"])), 18.0, 135.0)
    end_focal = clamp(float(p.get("endFocalMm", preset["defaultEndFocalMm"])), 18.0, 135.0)
    angle_deg = float(p.get("angleDeg", preset["defaultAngleDeg"]))
    intensity = clamp(float(p.get("intensity", preset["defaultIntensity"])), 0.0, 2.0)
    base_dist = float(p.get("baseDistanceM", preset["baseDistanceM"]))
    frame_count = max(2, int(round(duration_sec * fps)) + 1)
    return {
        "preset": preset["id"],
        "durationSec": duration_sec,
        "fps": fps,
        "aspect": aspect,
        "width": width,
        "height": height,
        "startFocalMm": start_focal,
        "endFocalMm": end_focal,
        "angleDeg": angle_deg,
        "intensity": intensity,
        "frameCount": frame_count,
        "baseDistanceM": base_dist,
    }


def generate_trajectory(raw_params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    params = normalize_params(raw_params)
    n = params["frameCount"]
    dur = params["durationSec"]
    f0 = params["startFocalMm"]
    f1 = params["endFocalMm"]
    d0 = params["baseDistanceM"]
    frames: List[Dict[str, Any]] = []

    for i in range(n):
        t = (i / (n - 1)) if n > 1 else 0.0
        s1 = smootherstep(t)
        s2 = double_smootherstep(t)
        time_sec = t * dur

        focal_mm = f0
        cam_pos = [0.0, 1.0, d0]
        target_pos = [0.0, 1.0, 0.0]
        yaw_deg = 0.0
        pitch_deg = 0.0
        roll_deg = 0.0
        ang_vel = 0.0
        blur_px = 0.0
        dist_m = d0

        if params["preset"] == "vertigo_dolly_zoom":
            focal_mm = lerp(f0, f1, s1)
            dist_m = d0 * (focal_mm / f0)
            elev_rad = params["angleDeg"] * DEG_TO_RAD
            cam_y = 0.95 + dist_m * math.sin(elev_rad) * 0.28
            cam_z = dist_m * math.cos(elev_rad * 0.28)
            cam_pos = [0.0, cam_y, cam_z]
            target_pos = [0.0, 0.95, 0.0]
            dist_m = v3_norm(v3_sub(cam_pos, target_pos))
            exact_scale = (d0 * (focal_mm / f0)) / max(dist_m, 1e-6)
            cam_pos = [
                target_pos[0] + (cam_pos[0] - target_pos[0]) * exact_scale,
                target_pos[1] + (cam_pos[1] - target_pos[1]) * exact_scale,
                target_pos[2] + (cam_pos[2] - target_pos[2]) * exact_scale,
            ]
            dist_m = v3_norm(v3_sub(cam_pos, target_pos))
            pitch_deg = math.atan2(target_pos[1] - cam_pos[1], cam_pos[2] - target_pos[2]) * RAD_TO_DEG
        elif params["preset"] == "whip_pan_match_cut":
            sweep = params["angleDeg"]
            focal_mm = lerp(f0, f1, s1)
            yaw_deg = -0.5 * sweep + sweep * s2
            ds_dt = double_smootherstep_deriv(t) / max(dur, 1e-6)
            ang_vel = sweep * ds_dt
            cam_pos = [0.0, 1.15, d0]
            yaw_rad = yaw_deg * DEG_TO_RAD
            look_dist = 3.8
            target_pos = [
                cam_pos[0] + math.sin(yaw_rad) * look_dist,
                1.05,
                cam_pos[2] - math.cos(yaw_rad) * look_dist,
            ]
            dist_m = d0
            pitch_deg = math.atan2(target_pos[1] - cam_pos[1], look_dist) * RAD_TO_DEG
            intr_whip = compute_intrinsics(focal_mm, params["width"], params["height"])
            shutter_sec = 0.5 / params["fps"]
            blur_px = abs(ang_vel * DEG_TO_RAD * intr_whip["fx"] * shutter_sec) * params["intensity"]
        elif params["preset"] == "bullet_time_orbit":
            orbit_sweep = params["angleDeg"]
            focal_mm = lerp(f0, f1, s1)
            yaw_deg = -0.5 * orbit_sweep + orbit_sweep * s1
            orbit_rad = yaw_deg * DEG_TO_RAD
            arc_elev = params["intensity"] * 0.9 * math.sin(math.pi * t)
            radius = d0
            cam_pos = [
                math.sin(orbit_rad) * radius,
                1.15 + arc_elev,
                math.cos(orbit_rad) * radius,
            ]
            target_pos = [0.0, 0.95, 0.0]
            dist_m = v3_norm(v3_sub(cam_pos, target_pos))
            ang_vel = orbit_sweep * (smootherstep_deriv(t) / max(dur, 1e-6))
            horiz_dist = math.sqrt(cam_pos[0] ** 2 + cam_pos[2] ** 2)
            pitch_deg = math.atan2(target_pos[1] - cam_pos[1], horiz_dist) * RAD_TO_DEG
        elif params["preset"] == "dutch_tilt_crane_drop":
            focal_mm = lerp(f0, f1, s1)
            crane_y = lerp(3.0, 0.55, s1)
            crane_z = lerp(5.2, 3.2, s1)
            crane_x = lerp(-0.35 * params["intensity"], 0.0, s1)
            roll_deg = lerp(params["angleDeg"], 0.0, s1)
            cam_pos = [crane_x, crane_y, crane_z]
            target_pos = [0.0, 1.0, 0.0]
            dist_m = v3_norm(v3_sub(cam_pos, target_pos))
            yaw_deg = math.atan2(-cam_pos[0], cam_pos[2]) * RAD_TO_DEG
            h_d = math.sqrt(cam_pos[0] ** 2 + cam_pos[2] ** 2)
            pitch_deg = math.atan2(target_pos[1] - cam_pos[1], h_d) * RAD_TO_DEG
            ang_vel = abs(params["angleDeg"]) * (smootherstep_deriv(t) / max(dur, 1e-6))
        else:
            focal_mm = f0
            cam_pos = [0.0, 1.05, d0]
            target_pos = [0.0, 1.05, 0.0]
            yaw_deg = 0.0
            pitch_deg = 0.0
            roll_deg = 0.0
            dist_m = d0
            ang_vel = 0.0
            blur_px = 0.0

        basis = build_look_at_opencv(cam_pos, target_pos, roll_deg)
        intr = compute_intrinsics(focal_mm, params["width"], params["height"])

        frames.append({
            "index": i,
            "t": t,
            "timeSec": time_sec,
            "focalLengthMm": focal_mm,
            "fovXDeg": intr["fovXDeg"],
            "fovYDeg": intr["fovYDeg"],
            "K": intr["K"],
            "fx": intr["fx"],
            "fy": intr["fy"],
            "cx": intr["cx"],
            "cy": intr["cy"],
            "position": cam_pos,
            "target": target_pos,
            "distanceM": dist_m,
            "yawDeg": yaw_deg,
            "pitchDeg": pitch_deg,
            "rollDeg": roll_deg,
            "angularVelocityDegPerSec": ang_vel,
            "motionBlurPx": blur_px,
            "right": basis["right"],
            "down": basis["down"],
            "forward": basis["forward"],
            "rC2W": basis["rC2W"],
            "rW2C": basis["rW2C"],
            "tW2C": basis["tW2C"],
            "c2w": basis["c2w"],
            "w2c": basis["w2c"],
            "detR": det_3x3(basis["rC2W"]),
            "orthoErr": ortho_error_3x3(basis["rC2W"]),
        })

    return frames


def project_point_3d(
    pt: List[float], frame_pose: Dict[str, Any], width: int, height: int
) -> Dict[str, Any]:
    dx = pt[0] - frame_pose["position"][0]
    dy = pt[1] - frame_pose["position"][1]
    dz = pt[2] - frame_pose["position"][2]
    r = frame_pose["right"]
    d = frame_pose["down"]
    f = frame_pose["forward"]
    xc = r[0] * dx + r[1] * dy + r[2] * dz
    yc = d[0] * dx + d[1] * dy + d[2] * dz
    zc = f[0] * dx + f[1] * dy + f[2] * dz
    if zc <= 0.05:
        return {"u": 0.0, "v": 0.0, "zc": zc, "xc": xc, "yc": yc, "visible": False}
    fx = (frame_pose["focalLengthMm"] / SENSOR_WIDTH_MM) * width
    fy = fx
    return {
        "u": width * 0.5 + fx * (xc / zc),
        "v": height * 0.5 + fy * (yc / zc),
        "zc": zc,
        "xc": xc,
        "yc": yc,
        "visible": True,
    }


def compute_vertigo_scale_drift(
    raw_params: Optional[Dict[str, Any]] = None,
    existing_frames: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, float]:
    params = normalize_params(raw_params)
    frames = existing_frames if existing_frames is not None else generate_trajectory(params)
    width, height = params["width"], params["height"]

    subj_h: List[float] = []
    bg_h: List[float] = []
    mid_h: List[float] = []
    for fr in frames:
        s_top = project_point_3d([0.0, SUBJECT_BASE_Y + SUBJECT_HEIGHT_M, 0.0], fr, width, height)
        s_bot = project_point_3d([0.0, SUBJECT_BASE_Y, 0.0], fr, width, height)
        b_top = project_point_3d([0.0, 4.0, FAR_SKYLINE_Z], fr, width, height)
        b_bot = project_point_3d([0.0, 0.0, FAR_SKYLINE_Z], fr, width, height)
        m_top = project_point_3d([0.0, 3.0, MID_PORTAL_Z], fr, width, height)
        m_bot = project_point_3d([0.0, 0.0, MID_PORTAL_Z], fr, width, height)
        subj_h.append(math.hypot(s_top["u"] - s_bot["u"], s_top["v"] - s_bot["v"]))
        bg_h.append(math.hypot(b_top["u"] - b_bot["u"], b_top["v"] - b_bot["v"]))
        mid_h.append(math.hypot(m_top["u"] - m_bot["u"], m_top["v"] - m_bot["v"]))

    s_ref = subj_h[0] or 1.0
    max_drift = max(abs(h - s_ref) / s_ref * 100.0 for h in subj_h)
    bg_min = min(bg_h)
    bg_max = max(bg_h)
    return {
        "subjectHeightStartPx": subj_h[0],
        "subjectHeightEndPx": subj_h[-1],
        "maxSubjectDriftPct": max_drift,
        "backgroundHeightStartPx": bg_h[0],
        "backgroundHeightEndPx": bg_h[-1],
        "backgroundParallaxRatio": (bg_max / bg_min) if bg_min > 1e-6 else 1.0,
        "midgroundStartPx": mid_h[0],
        "midgroundEndPx": mid_h[-1],
    }


def _round6(v: float) -> float:
    return round(v * 1e6) / 1e6


def _mat_round(mat: List[List[float]]) -> List[List[float]]:
    return [[_round6(x) for x in row] for row in mat]


def build_camera_traj_json(
    raw_params: Optional[Dict[str, Any]] = None,
    existing_frames: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    params = normalize_params(raw_params)
    frames = existing_frames if existing_frames is not None else generate_trajectory(params)
    drift = compute_vertigo_scale_drift(params, frames)

    peak_vel = max(abs(f["angularVelocityDegPerSec"]) for f in frames)
    peak_blur = max(f["motionBlurPx"] for f in frames)
    max_ortho = max(f["orthoErr"] for f in frames)
    max_det = max(abs(f["detR"] - 1.0) for f in frames)
    r0 = frames[0]["rC2W"]
    p0 = frames[0]["position"]

    out_frames = []
    for f in frames:
        r_rel = [
            [
                _round6(sum(r0[k][row] * f["rC2W"][k][col] for k in range(3)))
                for col in range(3)
            ]
            for row in range(3)
        ]
        out_frames.append({
            "frame_index": f["index"],
            "t": _round6(f["t"]),
            "time_sec": _round6(f["timeSec"]),
            "focal_mm": _round6(f["focalLengthMm"]),
            "fov_x_deg": _round6(f["fovXDeg"]),
            "fov_y_deg": _round6(f["fovYDeg"]),
            "distance_m": _round6(f["distanceM"]),
            "yaw_deg": _round6(f["yawDeg"]),
            "pitch_deg": _round6(f["pitchDeg"]),
            "roll_deg": _round6(f["rollDeg"]),
            "angular_velocity_deg_s": _round6(f["angularVelocityDegPerSec"]),
            "motion_blur_px": _round6(f["motionBlurPx"]),
            "position_world_m": [_round6(x) for x in f["position"]],
            "target_world_m": [_round6(x) for x in f["target"]],
            "delta_translation_m": [_round6(f["position"][idx] - p0[idx]) for idx in range(3)],
            "delta_rotation_from_f0": r_rel,
            "K": _mat_round(f["K"]),
            "c2w": _mat_round(f["c2w"]),
            "w2c": _mat_round(f["w2c"]),
            "det_r": _round6(f["detR"]),
        })

    return {
        "schema": "dolly24_camera_traj_v1",
        "convention": {
            "handedness": "right-handed",
            "world_axes": "+X right, +Y up, +Z toward viewer",
            "camera_axes": "OpenCV/CamCtrl (+X right, +Y down, +Z forward)",
            "extrinsic_note": "c2w transforms camera-space points to world-space; w2c is exact inverse.",
            "depth_convention": "metric linear z_c in meters; depth PNG encodes near=255 (1.0m) white to far=0 (32.0m) black",
        },
        "preset": params["preset"],
        "parameters": {
            "duration_sec": _round6(params["durationSec"]),
            "fps": params["fps"],
            "frame_count": params["frameCount"],
            "aspect": params["aspect"],
            "width": params["width"],
            "height": params["height"],
            "sensor_width_mm": SENSOR_WIDTH_MM,
            "start_focal_mm": _round6(params["startFocalMm"]),
            "end_focal_mm": _round6(params["endFocalMm"]),
            "angle_deg": _round6(params["angleDeg"]),
            "intensity": _round6(params["intensity"]),
            "base_distance_m": _round6(params["baseDistanceM"]),
        },
        "verification": {
            "so3_max_ortho_error": float(f"{max_ortho:.4e}"),
            "so3_max_det_error": float(f"{max_det:.4e}"),
            "subject_scale_max_drift_pct": _round6(drift["maxSubjectDriftPct"]),
            "background_parallax_ratio": _round6(drift["backgroundParallaxRatio"]),
            "peak_angular_velocity_deg_s": _round6(peak_vel),
            "peak_motion_blur_px": _round6(peak_blur),
        },
        "frames": out_frames,
    }


def _depth_gray(zc: float) -> int:
    norm = clamp((DEPTH_FAR_M - zc) / (DEPTH_FAR_M - DEPTH_NEAR_M), 0.0, 1.0)
    return int(round(norm * 255))


def _add_box(
    polys: List[Dict[str, Any]],
    cx: float, y0: float, cz: float,
    sx: float, sy: float, sz: float,
    color: Tuple[int, int, int],
    emissive: Optional[Tuple[int, int, int]] = None,
    flat_unlit: bool = False,
    layer: str = "arch",
) -> None:
    hx, hz = sx * 0.5, sz * 0.5
    x0, x1, y1, z0, z1 = cx - hx, cx + hx, y0 + sy, cz - hz, cz + hz
    v = [
        [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
        [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ]
    faces = [
        ([4, 5, 6, 7], (0.0, 0.0, 1.0)),
        ([1, 0, 3, 2], (0.0, 0.0, -1.0)),
        ([5, 1, 2, 6], (1.0, 0.0, 0.0)),
        ([0, 4, 7, 3], (-1.0, 0.0, 0.0)),
        ([7, 6, 2, 3], (0.0, 1.0, 0.0)),
    ]
    for idxs, nrm in faces:
        polys.append({
            "pts": [v[k] for k in idxs],
            "n": nrm,
            "color": color,
            "emissive": emissive,
            "flat_unlit": flat_unlit,
            "layer": layer,
        })


def _build_stage_polys() -> List[Dict[str, Any]]:
    polys: List[Dict[str, Any]] = []
    skyline = [
        (-23.0, 2.8, 2.2, 8.8, (26, 36, 56)),
        (-18.8, 3.0, 2.2, 11.4, (22, 32, 50)),
        (-14.6, 2.8, 2.0, 7.6, (30, 42, 66)),
        (-10.4, 3.0, 2.4, 10.6, (24, 34, 54)),
        (-6.0, 2.8, 2.2, 8.9, (32, 46, 72)),
        (-2.0, 2.6, 2.4, 11.8, (28, 40, 66)),
        (1.8, 2.8, 2.4, 9.8, (34, 48, 76)),
        (5.8, 2.8, 2.2, 12.2, (24, 35, 58)),
        (10.2, 3.0, 2.4, 8.4, (30, 42, 66)),
        (14.6, 3.0, 2.2, 10.8, (22, 31, 48)),
        (19.0, 3.2, 2.4, 9.2, (28, 38, 60)),
        (23.4, 3.0, 2.2, 7.4, (24, 34, 52)),
    ]
    for sx, sw, sd, sh, col in skyline:
        _add_box(polys, sx, 0.0, FAR_SKYLINE_Z, sw, sh, sd, col, layer="skyline")
        _add_box(
            polys, sx, sh * 0.62, FAR_SKYLINE_Z + sd * 0.5 + 0.02,
            sw * 0.78, 0.22, 0.04, (60, 125, 255), emissive=(25, 70, 165),
            flat_unlit=True, layer="skyline",
        )
    for b in range(-6, 7):
        bx = b * 2.15
        _add_box(polys, bx, 0.0, BACKWALL_Z, 0.62, 5.4, 0.55, (40, 48, 66), layer="backwall")
        if abs(b) % 2 == 1:
            _add_box(
                polys, bx, 0.35, BACKWALL_Z + 0.29, 0.09, 4.4, 0.05,
                (0, 96, 255), emissive=(0, 75, 225), flat_unlit=True, layer="backwall",
            )
    _add_box(polys, 0.0, 5.0, BACKWALL_Z, 26.8, 0.55, 0.72, (46, 54, 74), layer="backwall")
    for px in (-6.2, -2.05, 2.05, 6.2):
        _add_box(polys, px, 0.0, MID_PORTAL_Z, 0.36, 3.05, 0.42, (58, 67, 86), layer="mid")
    _add_box(polys, 0.0, 2.85, MID_PORTAL_Z, 4.46, 0.30, 0.46, (66, 76, 98), layer="mid")
    _add_box(polys, -4.65, 0.0, 0.4, 0.65, 1.95, 0.65, (72, 60, 56), layer="landmark")
    _add_box(polys, -4.65, 1.35, 0.74, 0.46, 0.22, 0.05, (255, 92, 24), emissive=(185, 60, 10), flat_unlit=True)
    _add_box(polys, 4.65, 0.0, 0.4, 0.65, 1.95, 0.65, (48, 66, 72), layer="landmark")
    _add_box(polys, 4.65, 1.35, 0.74, 0.46, 0.22, 0.05, (0, 230, 118), emissive=(0, 165, 85), flat_unlit=True)
    for fx in (-1.20, 1.20):
        _add_box(polys, fx, 0.0, FG_COLUMN_Z, 0.22, 3.25, 0.24, (76, 84, 102), layer="fg")
        _add_box(polys, fx, 0.0, FG_COLUMN_Z, 0.30, 0.16, 0.32, (60, 68, 84), layer="fg")
        _add_box(polys, fx, 0.4, FG_COLUMN_Z + 0.13, 0.032, 2.35, 0.025, (0, 115, 255), emissive=(0, 95, 245), flat_unlit=True)
    _add_box(polys, 0.0, 3.05, FG_COLUMN_Z, 2.74, 0.24, 0.28, (68, 76, 94), layer="fg")
    # Hero pedestal + 1.8m geometric figure
    _add_box(polys, 0.0, 0.0, 0.0, 0.92, 0.36, 0.92, (62, 70, 88), layer="hero")
    _add_box(polys, 0.0, 0.34, 0.0, 0.96, 0.035, 0.96, (0, 230, 118), emissive=(0, 150, 72), flat_unlit=True, layer="hero")
    _add_box(polys, -0.10, 0.36, 0.0, 0.15, 0.56, 0.17, (168, 178, 198), layer="hero")
    _add_box(polys, 0.10, 0.36, 0.0, 0.15, 0.56, 0.17, (168, 178, 198), layer="hero")
    _add_box(polys, 0.0, 0.90, 0.0, 0.34, 0.22, 0.24, (198, 208, 226), layer="hero")
    _add_box(polys, 0.0, 1.12, 0.0, 0.44, 0.36, 0.30, (224, 231, 244), layer="hero")
    _add_box(polys, 0.0, 1.27, 0.17, 0.16, 0.12, 0.04, (0, 71, 255), emissive=(0, 82, 255), flat_unlit=True, layer="hero")
    _add_box(polys, -0.29, 1.02, 0.02, 0.12, 0.44, 0.14, (188, 198, 218), layer="hero")
    _add_box(polys, 0.29, 1.02, 0.02, 0.12, 0.44, 0.14, (188, 198, 218), layer="hero")
    _add_box(polys, 0.0, 1.48, 0.0, 0.13, 0.08, 0.13, (175, 186, 206), layer="hero")
    _add_box(polys, 0.0, 1.56, 0.0, 0.23, 0.24, 0.22, (238, 242, 250), layer="hero")
    _add_box(polys, 0.0, 1.62, 0.12, 0.14, 0.042, 0.03, (229, 255, 0), emissive=(205, 230, 0), flat_unlit=True, layer="hero")
    return polys


def render_stage_image(
    frame_pose: Dict[str, Any], width: int, height: int, mode: str = "rgb"
) -> Image.Image:
    if mode == "depth":
        img = Image.new("RGB", (width, height), (0, 0, 0))
    else:
        img = Image.new("RGB", (width, height), (8, 12, 22))
    draw = ImageDraw.Draw(img)

    # Subtle vertical background gradient in RGB mode
    if mode == "rgb":
        for band in range(0, height, 6):
            frac = band / max(height, 1)
            r = int(5 + 15 * max(0.0, 1.0 - abs(frac - 0.65) * 2.2))
            g = int(7 + 25 * max(0.0, 1.0 - abs(frac - 0.65) * 2.2))
            b = int(12 + 44 * max(0.0, 1.0 - abs(frac - 0.65) * 2.2))
            draw.rectangle([0, band, width, band + 6], fill=(r, g, b))

    # Floor plane tiles
    for gz in range(-21, 7, 2 if mode == "depth" else 1):
        step_z = 2 if mode == "depth" else 1
        step_x = 3 if mode == "depth" else 1
        for gx in range(-15, 15, step_x):
            pts = [
                project_point_3d([float(gx), 0.0, float(gz)], frame_pose, width, height),
                project_point_3d([float(gx + step_x), 0.0, float(gz)], frame_pose, width, height),
                project_point_3d([float(gx + step_x), 0.0, float(gz + step_z)], frame_pose, width, height),
                project_point_3d([float(gx), 0.0, float(gz + step_z)], frame_pose, width, height),
            ]
            if not all(p["visible"] for p in pts):
                continue
            z_avg = sum(p["zc"] for p in pts) * 0.25
            poly_xy = [(p["u"], p["v"]) for p in pts]
            if mode == "depth":
                gv = _depth_gray(z_avg)
                draw.polygon(poly_xy, fill=(gv, gv, gv))
            else:
                alt = (gx + gz) & 1
                shade = 22 if alt else 13
                fade = clamp(1.0 - (z_avg - 4.0) / 28.0, 0.16, 1.0)
                col = (
                    int(shade * 0.9 * fade + 6 * (1 - fade)),
                    int(shade * 1.1 * fade + 9 * (1 - fade)),
                    int(shade * 1.65 * fade + 18 * (1 - fade)),
                )
                outline = (0, 82, 190) if (gx % 5 == 0 or gz % 5 == 0) else (28, 38, 56)
                draw.polygon(poly_xy, fill=col, outline=outline)

    polys = _build_stage_polys()
    draw_list = []
    cam_p = frame_pose["position"]
    for poly in polys:
        if mode == "depth" and poly["flat_unlit"]:
            continue
        projected = []
        ok = True
        z_sum = 0.0
        for pt in poly["pts"]:
            pr = project_point_3d(pt, frame_pose, width, height)
            if not pr["visible"] or pr["zc"] < 0.15:
                ok = False
                break
            projected.append(pr)
            z_sum += pr["zc"]
        if not ok:
            continue
        inv = 1.0 / len(poly["pts"])
        cx = sum(pt[0] for pt in poly["pts"]) * inv
        cy = sum(pt[1] for pt in poly["pts"]) * inv
        cz = sum(pt[2] for pt in poly["pts"]) * inv
        to_cam = [cam_p[0] - cx, cam_p[1] - cy, cam_p[2] - cz]
        if not poly["flat_unlit"] and v3_dot(list(poly["n"]), to_cam) < -0.05:
            continue
        depth = z_sum * inv + (0.25 if poly["layer"] == "skyline" else 0.0)
        draw_list.append((depth, poly, projected))

    draw_list.sort(key=lambda item: item[0], reverse=True)
    for depth, poly, pp in draw_list:
        xy = [(p["u"], p["v"]) for p in pp]
        if mode == "depth":
            gv = _depth_gray(depth)
            draw.polygon(xy, fill=(gv, gv, gv))
        else:
            if poly["flat_unlit"]:
                em = poly["emissive"] or (0, 0, 0)
                col = tuple(int(clamp(poly["color"][c] + em[c], 0, 255)) for c in range(3))
                draw.polygon(xy, fill=col)
            else:
                ndl = max(0.0, v3_dot(list(poly["n"]), list(KEY_LIGHT)))
                hemi = 0.42 + 0.16 * poly["n"][1]
                rim = 0.08 * max(0.0, -poly["n"][2])
                lit = hemi + ndl * 0.62 + rim
                fog_t = clamp((depth - 7.0) / 34.0, 0.0, 0.50)
                base = poly["color"]
                col = (
                    int(clamp(base[0] * lit * (1 - fog_t) + 18 * fog_t, 0, 255)),
                    int(clamp(base[1] * lit * (1 - fog_t) + 32 * fog_t, 0, 255)),
                    int(clamp(base[2] * lit * (1 - fog_t) + 64 * fog_t, 0, 255)),
                )
                draw.polygon(xy, fill=col, outline=(85, 110, 155))

    blur_px = min(float(frame_pose.get("motionBlurPx", 0.0)), 128.0) if mode == "rgb" else 0.0
    if blur_px > 2.0:
        acc = Image.new("RGB", (width, height), (0, 0, 0))
        taps = 11
        half_span = blur_px * 0.5
        weights = [math.exp(-((t / (taps - 1)) * 2.0 - 1.0) ** 2 * 1.4) for t in range(taps)]
        w_sum = sum(weights)
        for idx, wt in enumerate(weights):
            frac = (idx / (taps - 1)) * 2.0 - 1.0
            dx = frac * half_span
            shifted = img.transform((width, height), Image.Transform.AFFINE, (1, 0, -dx, 0, 1, 0))
            scaled = shifted.point(lambda px, scale=(wt / w_sum): int(round(px * scale)))
            acc = ImageChops.add(acc, scaled)
        return acc

    return img


def export_pack_cli(
    out_dir: Path,
    preset: str = "vertigo_dolly_zoom",
    aspect: str = "16:9",
    fps: int = 24,
    duration_sec: float = 3.0,
    start_focal: Optional[float] = None,
    end_focal: Optional[float] = None,
    render_mp4: bool = True,
) -> Dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    raw: Dict[str, Any] = {
        "preset": preset,
        "aspect": aspect,
        "fps": fps,
        "durationSec": duration_sec,
    }
    if start_focal is not None:
        raw["startFocalMm"] = start_focal
    if end_focal is not None:
        raw["endFocalMm"] = end_focal

    params = normalize_params(raw)
    frames = generate_trajectory(params)
    traj = build_camera_traj_json(params, frames)

    w, h = params["width"], params["height"]
    kf_dir = out_dir / "keyframes"
    kf_dir.mkdir(parents=True, exist_ok=True)

    mid_idx = (len(frames) - 1) // 2
    for label, idx in (("first", 0), ("mid", mid_idx), ("last", len(frames) - 1)):
        render_stage_image(frames[idx], w, h, "rgb").save(kf_dir / f"{label}_frame_rgb.png")
        render_stage_image(frames[idx], w, h, "depth").save(kf_dir / f"{label}_frame_depth.png")

    traj_path = out_dir / "camera_traj_4x4.json"
    traj_path.write_text(json.dumps(traj, indent=2), encoding="utf-8")

    mp4_path: Optional[Path] = None
    if render_mp4:
        mp4_path = out_dir / f"depth_{fps}fps.mp4"
        with tempfile.TemporaryDirectory(prefix="dolly24_frames_") as tmp:
            tmp_path = Path(tmp)
            seq_w = 640 if w >= h else int(round(640 * (w / h) / 2) * 2)
            seq_h = int(round(640 * (h / w) / 2) * 2) if w >= h else 640
            for idx, fr in enumerate(frames):
                render_stage_image(fr, seq_w, seq_h, "depth").save(tmp_path / f"f_{idx + 1:04d}.png")
            cmd = [
                "ffmpeg", "-y", "-framerate", str(fps),
                "-i", str(tmp_path / "f_%04d.png"),
                "-c:v", "libx264", "-pix_fmt", "yuv420p",
                "-r", str(fps), "-vsync", "cfr",
                "-colorspace", "bt709", "-color_primaries", "bt709",
                "-color_trc", "bt709", "-color_range", "tv",
                "-crf", "18", "-movflags", "+faststart",
                str(mp4_path),
            ]
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    return {
        "out_dir": str(out_dir),
        "preset": params["preset"],
        "frame_count": len(frames),
        "traj_path": str(traj_path),
        "mp4_path": str(mp4_path) if mp4_path else None,
        "verification": traj["verification"],
    }


def build_itch_html5_zip(project_dir: Path, dist_zip_path: Path) -> Path:
    dist_zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(dist_zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for rel_name in HTML5_DIST_FILES:
            src = project_dir / rel_name
            if not src.exists():
                raise FileNotFoundError(f"Missing required HTML5 file: {src}")
            zf.write(src, arcname=rel_name)
    return dist_zip_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Dolly24-Kinetic Python CLI & HTML5 packager")
    parser.add_argument("--preset", default="vertigo_dolly_zoom", choices=list(PRESET_MAP.keys()))
    parser.add_argument("--aspect", default="16:9", choices=list(ASPECT_RES.keys()))
    parser.add_argument("--fps", type=int, default=24)
    parser.add_argument("--duration", type=float, default=3.0)
    parser.add_argument("--start-focal", type=float, default=None)
    parser.add_argument("--end-focal", type=float, default=None)
    parser.add_argument("--out-dir", type=Path, default=None)
    parser.add_argument("--no-mp4", action="store_true")
    parser.add_argument("--build-dist-zip", action="store_true")
    args = parser.parse_args()

    project_dir = Path(__file__).resolve().parent
    if args.build_dist_zip:
        out_zip = build_itch_html5_zip(project_dir, project_dir / "dist" / "dolly24_kinetic_itch_html5.zip")
        print(json.dumps({"dist_zip": str(out_zip), "size_bytes": out_zip.stat().st_size}))
        if args.out_dir is None:
            return

    if args.out_dir is not None:
        result = export_pack_cli(
            out_dir=args.out_dir,
            preset=args.preset,
            aspect=args.aspect,
            fps=args.fps,
            duration_sec=args.duration,
            start_focal=args.start_focal,
            end_focal=args.end_focal,
            render_mp4=not args.no_mp4,
        )
        print(json.dumps(result, indent=2))
    elif not args.build_dist_zip:
        params = normalize_params({"preset": args.preset, "aspect": args.aspect, "fps": args.fps, "durationSec": args.duration})
        traj = build_camera_traj_json(params)
        print(json.dumps(traj["verification"], indent=2))


if __name__ == "__main__":
    main()
