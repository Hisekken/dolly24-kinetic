"""Verification suite for Dolly24-Kinetic.

Covers:
1. SO(3) orthonormality and det(R) = +1.0 across all frames of all 5 presets.
2. Vertigo Dolly-Zoom optical invariance (< 0.5% subject drift, >= 2.2x bg parallax).
3. Whip-Pan Match-Cut 120 deg sweep with peak angular velocity at t = 0.5.
4. Locked Tripod exact zero translation and identity relative rotation.
5. JS <-> Python numerical parity (< 1e-4 max abs error across all 5 presets).
6. Pure JS PKZIP writer verified via Node.js + Python zipfile.ZipFile.testzip().
7. Workflow JSON validity & positive-only prompt hygiene (zero negation leaks).
8. Offline web hygiene (zero external CDNs, zero hardcoded local OS paths).
9. Honest waitlist UI, clean HUD-free exports, and FOV spacing.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_DIR))

import dolly24_generator as dg  # noqa: E402

_LOCAL_PATH_RE = re.compile(r"(?:\b[A-Za-z]:\\|/(?:home|Users)/)")


class TestDolly24MathAndHygiene(unittest.TestCase):
    def test_01_so3_orthonormality_all_presets(self) -> None:
        for preset in dg.PRESETS:
            pid = preset["id"]
            frames = dg.generate_trajectory({"preset": pid})
            self.assertGreaterEqual(len(frames), 2, pid)
            for fr in frames:
                ortho = dg.ortho_error_3x3(fr["rC2W"])
                det_err = abs(fr["detR"] - 1.0)
                self.assertLess(ortho, 1e-6, f"{pid} f={fr['index']} ortho={ortho}")
                self.assertLess(det_err, 1e-6, f"{pid} f={fr['index']} det_err={det_err}")

    def test_02_vertigo_optical_invariance(self) -> None:
        params = {
            "preset": "vertigo_dolly_zoom",
            "startFocalMm": 28.0,
            "endFocalMm": 85.0,
            "durationSec": 3.0,
            "fps": 24,
            "aspect": "16:9",
        }
        frames = dg.generate_trajectory(params)
        drift = dg.compute_vertigo_scale_drift(params, frames)
        self.assertLess(
            drift["maxSubjectDriftPct"],
            0.5,
            f"Subject drift exceeded 0.5%: {drift}",
        )
        self.assertGreaterEqual(
            drift["backgroundParallaxRatio"],
            2.2,
            f"Background parallax ratio below 2.2x: {drift}",
        )

    def test_03_whip_pan_120_peak_center(self) -> None:
        frames = dg.generate_trajectory({
            "preset": "whip_pan_match_cut",
            "angleDeg": 120.0,
            "durationSec": 2.5,
            "fps": 24,
        })
        sweep = frames[-1]["yawDeg"] - frames[0]["yawDeg"]
        self.assertAlmostEqual(sweep, 120.0, places=5)
        peak_frame = max(frames, key=lambda f: f["angularVelocityDegPerSec"])
        self.assertAlmostEqual(peak_frame["t"], 0.5, places=2)
        self.assertGreater(peak_frame["motionBlurPx"], 20.0)
        self.assertAlmostEqual(frames[0]["angularVelocityDegPerSec"], 0.0, places=5)
        self.assertAlmostEqual(frames[-1]["angularVelocityDegPerSec"], 0.0, places=5)

    def test_04_locked_tripod_exact_zero_drift(self) -> None:
        traj = dg.build_camera_traj_json({"preset": "locked_tripod_antidrift"})
        for fr in traj["frames"]:
            self.assertEqual(fr["delta_translation_m"], [0.0, 0.0, 0.0])
            self.assertEqual(
                fr["delta_rotation_from_f0"],
                [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]],
            )
            self.assertEqual(fr["yaw_deg"], 0.0)
            self.assertEqual(fr["pitch_deg"], 0.0)
            self.assertEqual(fr["roll_deg"], 0.0)
            self.assertAlmostEqual(fr["det_r"], 1.0, places=6)

    def test_05_js_python_parity_all_presets(self) -> None:
        js_script = (
            "const M = require('./camera_math.js');"
            "const out = {};"
            "for (const p of M.PRESETS) {"
            "  out[p.id] = M.buildCameraTrajJson({ preset: p.id });"
            "}"
            "process.stdout.write(JSON.stringify(out));"
        )
        proc = subprocess.run(
            ["node", "-e", js_script],
            cwd=str(PROJECT_DIR),
            capture_output=True,
            text=True,
            check=True,
        )
        js_all = json.loads(proc.stdout)
        for preset in dg.PRESETS:
            pid = preset["id"]
            py_traj = dg.build_camera_traj_json({"preset": pid})
            js_traj = js_all[pid]
            self.assertEqual(len(py_traj["frames"]), len(js_traj["frames"]), pid)
            for pf, jf in zip(py_traj["frames"], js_traj["frames"]):
                for key in (
                    "focal_mm",
                    "fov_x_deg",
                    "fov_y_deg",
                    "distance_m",
                    "yaw_deg",
                    "pitch_deg",
                    "roll_deg",
                    "motion_blur_px",
                ):
                    self.assertLess(abs(pf[key] - jf[key]), 1e-4, f"{pid} {key} f={pf['frame_index']}")
                for r in range(3):
                    self.assertLess(abs(pf["position_world_m"][r] - jf["position_world_m"][r]), 1e-4)
                    for c in range(4):
                        self.assertLess(abs(pf["c2w"][r][c] - jf["c2w"][r][c]), 1e-4)
                        self.assertLess(abs(pf["w2c"][r][c] - jf["w2c"][r][c]), 1e-4)

    def test_06_pure_js_zip_writer_valid(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out_zip = Path(tmp) / "node_test.zip"
            js_script = (
                "const fs = require('fs');"
                "const Z = require('./zip_writer.js');"
                "const payload = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);"
                "const bytes = Z.buildZipBytes(["
                "  { name: 'hello/world.txt', data: 'Dolly24 optical check — UTF-8 OK' },"
                "  { name: 'bin/sample.png', data: new Uint8Array(payload) }"
                "]);"
                f"fs.writeFileSync({json.dumps(str(out_zip))}, Buffer.from(bytes));"
            )
            subprocess.run(["node", "-e", js_script], cwd=str(PROJECT_DIR), check=True)
            with zipfile.ZipFile(out_zip, "r") as zf:
                self.assertIsNone(zf.testzip())
                self.assertEqual(zf.namelist(), ["hello/world.txt", "bin/sample.png"])
                self.assertEqual(
                    zf.read("hello/world.txt").decode("utf-8"),
                    "Dolly24 optical check — UTF-8 OK",
                )
                self.assertEqual(zf.read("bin/sample.png")[:8], b"\x89PNG\r\n\x1a\n")

    def test_07_workflow_json_and_positive_prompts(self) -> None:
        banned_negations = ("no zoom", "no pan", "no motion", "no camera movement", "do not zoom", "do not pan")
        js_script = (
            "const M = require('./camera_math.js');"
            "const T = require('./workflow_templates.js');"
            "const out = {};"
            "for (const p of M.PRESETS) {"
            "  const params = M.normalizeParams({ preset: p.id });"
            "  const traj = M.buildCameraTrajJson(params);"
            "  const pr = T.buildEnginePrompts(params, traj);"
            "  const wf = T.buildComfyUiWorkflow(params, pr, 25);"
            "  out[p.id] = { prompts: pr, workflow: wf, readme: T.buildPackReadme(params) };"
            "}"
            "process.stdout.write(JSON.stringify(out));"
        )
        proc = subprocess.run(
            ["node", "-e", js_script],
            cwd=str(PROJECT_DIR),
            capture_output=True,
            text=True,
            check=True,
        )
        data = json.loads(proc.stdout)
        for preset in dg.PRESETS:
            pid = preset["id"]
            item = data[pid]
            wf = item["workflow"]
            self.assertEqual(wf["version"], 0.4)
            self.assertIsInstance(wf["nodes"], list)
            self.assertGreaterEqual(len(wf["nodes"]), 12)
            link_ids = {lk[0] for lk in wf["links"]}
            self.assertEqual(len(link_ids), len(wf["links"]))
            node_map = {n["id"]: n for n in wf["nodes"]}
            node_ids = set(node_map.keys())
            input_slot_targets = set()
            expected_out_links = {}
            for lk in wf["links"]:
                lid, src_id, src_slot, dst_id, dst_slot, _tp = lk
                self.assertIn(src_id, node_ids)
                self.assertIn(dst_id, node_ids)
                self.assertLessEqual(lid, wf["last_link_id"])
                pair = (dst_id, dst_slot)
                self.assertNotIn(pair, input_slot_targets, f"Duplicate target slot on {pid}: {pair}")
                input_slot_targets.add(pair)
                expected_out_links.setdefault((src_id, src_slot), set()).add(lid)
                dst_node = node_map[dst_id]
                self.assertEqual(dst_node["inputs"][dst_slot]["link"], lid)

            for node in wf["nodes"]:
                for slot_idx, out_sock in enumerate(node.get("outputs", [])):
                    self.assertNotIn("link", out_sock, f"Unexpected 'link' key on output socket of node {node['id']}")
                    declared = set(out_sock.get("links") or [])
                    expected = expected_out_links.get((node["id"], slot_idx), set())
                    self.assertEqual(declared, expected, f"{pid} node {node['id']} out[{slot_idx}] mismatch")

            ckpt_node = next(n for n in wf["nodes"] if n["type"] == "CheckpointLoaderSimple")
            self.assertEqual(ckpt_node["widgets_values"][0], "ltxv-2b-0.9.8-distilled-fp8.safetensors")
            clip_node = next(n for n in wf["nodes"] if n["type"] == "CLIPLoader")
            self.assertEqual(clip_node["widgets_values"][0], "t5xxl_fp8_e4m3fn.safetensors")
            self.assertEqual(clip_node["widgets_values"][1], "ltxv")
            crop_node = next(n for n in wf["nodes"] if n["type"] == "LTXVCropGuides")
            vae_node = next(n for n in wf["nodes"] if n["type"] == "VAEDecode")
            crop_to_vae = [lk for lk in wf["links"] if lk[1] == crop_node["id"] and lk[3] == vae_node["id"]]
            self.assertEqual(len(crop_to_vae), 1)
            self.assertEqual(crop_to_vae[0][2], 2, "LTXVCropGuides latent output must be slot 2")
            self.assertEqual(crop_node["outputs"][2]["type"], "LATENT")

            prompt_text_low = item["prompts"]["text"].lower()
            for neg in banned_negations:
                self.assertNotIn(neg, prompt_text_low, f"Found leaking negation '{neg}' in {pid}")

    def test_08_offline_hygiene_and_no_local_paths(self) -> None:
        text_exts = {".html", ".css", ".js", ".py", ".json", ".txt", ".md"}
        skip_dirs = {".git", "__pycache__", "dist"}
        bad_hosts = ("unpkg.com", "jsdelivr.net", "cdnjs.", "fonts.googleapis.com", "http://", "https://")
        for path in PROJECT_DIR.rglob("*"):
            if not path.is_file():
                continue
            if any(part in skip_dirs for part in path.relative_to(PROJECT_DIR).parts):
                continue
            if path.suffix.lower() not in text_exts:
                continue
            content = path.read_text(encoding="utf-8", errors="ignore")
            low = content.lower()
            self.assertIsNone(_LOCAL_PATH_RE.search(content), f"Absolute local OS path found in {path}")
            if path.suffix.lower() in {".html", ".css", ".js"}:
                for bad_host in bad_hosts:
                    self.assertNotIn(bad_host, low, f"External ref '{bad_host}' in {path}")

        workflow_json = PROJECT_DIR / "workflows" / "comfyui_dolly24_flf2v_workflow.json"
        if workflow_json.exists():
            parsed = json.loads(workflow_json.read_text(encoding="utf-8"))
            self.assertEqual(parsed["version"], 0.4)
            self.assertGreaterEqual(len(parsed["nodes"]), 12)

    def test_09_honest_waitlist_clean_exports_and_hud_spacing(self) -> None:
        app_js = (PROJECT_DIR / "app.js").read_text(encoding="utf-8")
        index_html = (PROJECT_DIR / "index.html").read_text(encoding="utf-8")
        renderer_js = (PROJECT_DIR / "scene_renderer.js").read_text(encoding="utf-8")

        self.assertIn("var WAITLIST_URL = '';", app_js)
        self.assertNotIn("localStorage", app_js)
        self.assertNotIn("dolly24_waitlist_email", app_js)
        self.assertNotIn('type="email"', index_html)
        self.assertIn("° x ", renderer_js)
        self.assertNotIn("°×", renderer_js)

        export_start = app_js.index("function exportUniversalPack()")
        export_end = app_js.index("function tick(", export_start)
        export_block = app_js[export_start:export_end]
        self.assertGreaterEqual(export_block.count("R.renderFrame("), 2)
        self.assertEqual(export_block.count("R.renderFrame("), export_block.count("showHud: false"))
        self.assertNotIn("showHud: true", export_block)


if __name__ == "__main__":
    unittest.main(verbosity=2)
