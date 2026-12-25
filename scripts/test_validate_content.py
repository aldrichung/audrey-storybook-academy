#!/usr/bin/env python3
"""Automated unit & integration tests for scripts/validate_content.py and CI allowlist."""

from __future__ import annotations

import copy
import json
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import validate_content as vc  # noqa: E402


def make_png_bytes(width: int, height: int, rgb: tuple[int, int, int] = (240, 140, 80)) -> bytes:
    """Create a valid minimal RGB PNG with exact dimensions using stdlib only."""
    row = b"\x00" + bytes(rgb) * width
    raw = row * height
    compressed = zlib.compress(raw, level=9)

    def chunk(tag: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", compressed)
        + chunk(b"IEND", b"")
    )


def make_jpeg_header_bytes(width: int, height: int) -> bytes:
    """Create minimal valid JPEG header bytes with APP0 + SOF0 + EOI."""
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    # SOF0: length=11 (2 + 1 precision + 2 height + 2 width + 1 components + 3 comp info)
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, height, width, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof0 + b"\xff\xd9"


def make_webp_vp8x_bytes(width: int, height: int) -> bytes:
    """Create minimal valid WebP VP8X bytes with exact dimensions."""
    w_minus_1 = (width - 1).to_bytes(3, "little")
    h_minus_1 = (height - 1).to_bytes(3, "little")
    vp8x_payload = b"\x00\x00\x00\x00" + w_minus_1 + h_minus_1
    riff_body = b"WEBP" + b"VP8X" + struct.pack("<I", len(vp8x_payload)) + vp8x_payload
    return b"RIFF" + struct.pack("<I", len(riff_body)) + riff_body


class TestImageParsing(unittest.TestCase):
    def test_parse_png_jpeg_webp_dimensions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            png_path = tdir / "a.png"
            jpg_path = tdir / "b.jpg"
            webp_path = tdir / "c.webp"
            bad_path = tdir / "bad.jpg"

            png_path.write_bytes(make_png_bytes(640, 480))
            jpg_path.write_bytes(make_jpeg_header_bytes(1200, 900))
            webp_path.write_bytes(make_webp_vp8x_bytes(800, 600))
            bad_path.write_text("not an image", encoding="utf-8")

            self.assertEqual(vc.get_image_dimensions(png_path), (640, 480))
            self.assertEqual(vc.get_image_dimensions(jpg_path), (1200, 900))
            self.assertEqual(vc.get_image_dimensions(webp_path), (800, 600))
            self.assertIsNone(vc.get_image_dimensions(bad_path))


class TestContentValidation(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.work_root = Path(self.tmp_dir.name)
        shutil.copytree(ROOT / "concepts", self.work_root / "concepts")
        shutil.copytree(ROOT / "narrative", self.work_root / "narrative")

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def _load_json(self, rel_path: str) -> dict:
        return json.loads((self.work_root / rel_path).read_text(encoding="utf-8"))

    def _save_json(self, rel_path: str, data: dict) -> None:
        (self.work_root / rel_path).write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    def test_repo_examples_pass_cleanly(self) -> None:
        errors, concept_count, scene_count = vc.validate_all(ROOT)
        self.assertEqual(errors, [], f"Expected zero errors, got: {errors}")
        self.assertGreaterEqual(concept_count, 2)
        self.assertGreaterEqual(scene_count, 1)

    def test_cli_exit_zero_on_repo(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "validate_content.py")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        self.assertIn("[OK]", proc.stdout)

    def test_missing_license_fields_rejected(self) -> None:
        for field in ("credit", "license", "sourceUrl"):
            with self.subTest(missing_field=field):
                tmp_sub = Path(self.tmp_dir.name) / f"sub_{field}"
                shutil.copytree(self.work_root / "concepts", tmp_sub / "concepts")
                shutil.copytree(self.work_root / "narrative", tmp_sub / "narrative")
                cpath = tmp_sub / "concepts" / "sunset" / "concept.json"
                data = json.loads(cpath.read_text(encoding="utf-8"))
                del data["photos"][0][field]
                cpath.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")

                errors, _, _ = vc.validate_all(tmp_sub)
                self.assertTrue(
                    any(field in e for e in errors),
                    f"Expected error mentioning '{field}', got: {errors}",
                )

    def test_non_allowlisted_license_rejected(self) -> None:
        data = self._load_json("concepts/sunset/concept.json")
        data["photos"][0]["license"] = "CC BY-NC 4.0"
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("not in allowlist" in e for e in errors), errors)

    def test_all_allowlisted_licenses_accepted(self) -> None:
        for lic, url in [
            ("CC0", "https://example.org/1"),
            ("CC BY", "https://example.org/2"),
            ("CC BY-SA", "https://example.org/3"),
            ("公有領域", "https://example.org/4"),
            ("家長自行提供", "local://parent-provided/photo"),
        ]:
            with self.subTest(license=lic):
                data = self._load_json("concepts/sunset/concept.json")
                data["photos"][0]["license"] = lic
                data["photos"][0]["sourceUrl"] = url
                self._save_json("concepts/sunset/concept.json", data)
                errors, _, _ = vc.validate_all(self.work_root)
                self.assertEqual(errors, [], f"License {lic!r} should pass, got: {errors}")

    def test_missing_image_file_rejected(self) -> None:
        (self.work_root / "concepts" / "sunset" / "assets" / "2.png").unlink()
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("missing image file" in e for e in errors), errors)

    def test_image_oversize_bytes_rejected(self) -> None:
        # > 300 KB valid PNG (append padding comment chunk or inflate bytes > 307200)
        png = make_png_bytes(100, 100)
        oversized = png + b"\x00" * (vc.MAX_IMAGE_BYTES + 10)
        (self.work_root / "concepts" / "sunset" / "assets" / "2.png").write_bytes(oversized)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("exceeds" in e and "bytes" in e for e in errors), errors)

    def test_image_width_exceeds_1200px_rejected(self) -> None:
        # 1201px wide JPEG header (small bytes, over width limit)
        data = self._load_json("concepts/sunset/concept.json")
        (self.work_root / "concepts" / "sunset" / "assets" / "wide.jpg").write_bytes(
            make_jpeg_header_bytes(1201, 600)
        )
        data["photos"][1]["file"] = "assets/wide.jpg"
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("1201px exceeds limit 1200px" in e for e in errors), errors)

    def test_image_width_exact_1200px_allowed(self) -> None:
        data = self._load_json("concepts/sunset/concept.json")
        (self.work_root / "concepts" / "sunset" / "assets" / "ok1200.jpg").write_bytes(
            make_jpeg_header_bytes(1200, 800)
        )
        data["photos"][1]["file"] = "assets/ok1200.jpg"
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertEqual(errors, [], errors)

    def test_fewer_than_two_photos_rejected(self) -> None:
        data = self._load_json("concepts/sunset/concept.json")
        data["photos"] = data["photos"][:1]
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("at least 2 photos" in e for e in errors), errors)

    def test_multiple_or_zero_correct_rejected(self) -> None:
        # Case 1: useSentences has 2 correct
        data = self._load_json("concepts/sunset/concept.json")
        data["useSentences"][1]["correct"] = True
        self._save_json("concepts/sunset/concept.json", data)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("useSentences: must have exactly 1 correct" in e for e in errors), errors)

        # Case 2: useSentences has 0 correct
        data = self._load_json("concepts/sunset/concept.json")
        for s in data["useSentences"]:
            s["correct"] = False
        self._save_json("concepts/sunset/concept.json", data)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("useSentences: must have exactly 1 correct" in e for e in errors), errors)

        # Restore concept, test scene q1 & sentenceChoice
        shutil.copy(ROOT / "concepts" / "sunset" / "concept.json", self.work_root / "concepts" / "sunset" / "concept.json")

        scene = self._load_json("narrative/sunset-beach-walk/scene.json")
        scene["q1"][0]["options"][1]["correct"] = True
        scene["sentenceChoice"][0]["correct"] = False
        self._save_json("narrative/sunset-beach-walk/scene.json", scene)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("q1[0].options: must have exactly 1 correct" in e for e in errors), errors)
        self.assertTrue(any("sentenceChoice: must have exactly 1 correct" in e for e in errors), errors)

    def test_zhuyin_missing_or_mismatch_in_all_four_required_fields(self) -> None:
        base = self._load_json("concepts/sunset/concept.json")

        # 1. word chars mismatch
        d1 = copy.deepcopy(base)
        d1["chars"] = [{"c": "夕", "z": "ㄒㄧˋ"}]
        self._save_json("concepts/sunset/concept.json", d1)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("word: chars joined" in e for e in errors), errors)

        # 2. definitionChars missing
        d2 = copy.deepcopy(base)
        del d2["definitionChars"]
        self._save_json("concepts/sunset/concept.json", d2)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("definition: missing or empty Zhuyin chars" in e for e in errors), errors)

        # 3. contrast.noteChars punctuation has non-empty z
        d3 = copy.deepcopy(base)
        d3["contrast"][0]["noteChars"][-1]["z"] = "ㄚ"
        self._save_json("concepts/sunset/concept.json", d3)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("punctuation" in e and "empty z" in e for e in errors), errors)

        # 4. useSentences chars has non-standard Zhuyin (pinyin / invalid tone)
        d4 = copy.deepcopy(base)
        d4["useSentences"][0]["chars"][0]["z"] = "bang4"
        self._save_json("concepts/sunset/concept.json", d4)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("useSentences[0]: invalid Zhuyin" in e for e in errors), errors)

        # 5. CJK char missing z
        d5 = copy.deepcopy(base)
        d5["definitionChars"][0]["z"] = ""
        self._save_json("concepts/sunset/concept.json", d5)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("must have non-empty Zhuyin z" in e for e in errors), errors)

        # 6. Multi-character entry packed into single c rejected
        d6 = copy.deepcopy(base)
        d6["chars"] = [{"c": "夕陽", "z": "ㄒㄧˋ"}]
        self._save_json("concepts/sunset/concept.json", d6)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("single-character string" in e for e in errors), errors)

    def test_duplicate_id_and_invalid_json_rejected(self) -> None:
        manifest = self._load_json("concepts/manifest.json")
        manifest["concepts"].append(copy.deepcopy(manifest["concepts"][0]))
        self._save_json("concepts/manifest.json", manifest)
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("Duplicate concept id" in e for e in errors), errors)

        (self.work_root / "narrative" / "manifest.json").write_text("{broken json", encoding="utf-8")
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("Invalid JSON in narrative/manifest.json" in e for e in errors), errors)

    def test_scene_missing_image_rejected(self) -> None:
        (self.work_root / "narrative" / "sunset-beach-walk" / "assets" / "scene.png").unlink()
        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("missing image file" in e for e in errors), errors)

    def test_contrast_target_must_exist(self) -> None:
        data = self._load_json("concepts/sunset/concept.json")
        data["contrast"][0]["id"] = "non-existent-concept"
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("does not exist" in e for e in errors), errors)

    def test_contrast_self_reference_rejected(self) -> None:
        data = self._load_json("concepts/sunset/concept.json")
        data["contrast"][0]["id"] = "sunset"
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("cannot reference itself" in e for e in errors), errors)

    def test_scene_unknown_concept_and_invalid_blocks_rejected(self) -> None:
        scene = self._load_json("narrative/sunset-beach-walk/scene.json")
        scene["concepts"] = ["ghost-concept"]
        scene["blocks"]["answer"]["where"] = "在火星"
        scene["rubric"]["what"] = []
        self._save_json("narrative/sunset-beach-walk/scene.json", scene)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("unknown concept 'ghost-concept'" in e for e in errors), errors)
        self.assertTrue(any("blocks.answer.where" in e for e in errors), errors)
        self.assertTrue(any("rubric.what" in e for e in errors), errors)

    def test_emotion_concept_requires_caption_chars(self) -> None:
        manifest = self._load_json("concepts/manifest.json")
        manifest["concepts"][0]["category"] = "emotion"
        self._save_json("concepts/manifest.json", manifest)

        data = self._load_json("concepts/sunset/concept.json")
        data["category"] = "emotion"
        del data["photos"][0]["captionChars"]
        self._save_json("concepts/sunset/concept.json", data)

        errors, _, _ = vc.validate_all(self.work_root)
        self.assertTrue(any("required for emotion" in e for e in errors), errors)


class TestCIAllowlistAndWorkflows(unittest.TestCase):
    def test_concepts_only_paths_pass_allowlist(self) -> None:
        changed = [
            "concepts/manifest.json",
            "concepts/lake/concept.json",
            "concepts/lake/assets/1.jpg",
            "concepts/lake/assets/2.jpg",
        ]
        self.assertEqual(vc.check_allowlist_paths(changed), [])

    def test_mixed_content_paths_pass_allowlist(self) -> None:
        changed = [
            "lessons/manifest.json",
            "lessons/2026-12-26-zhuyin-demo/lesson.json",
            "concepts/manifest.json",
            "narrative/manifest.json",
            "narrative/lake-picnic/scene.json",
        ]
        self.assertEqual(vc.check_allowlist_paths(changed), [])

    def test_outside_paths_rejected_by_allowlist(self) -> None:
        changed = [
            "concepts/manifest.json",
            "app.js",
            ".github/workflows/auto-merge-lessons.yml",
        ]
        disallowed = vc.check_allowlist_paths(changed)
        self.assertEqual(disallowed, ["app.js", ".github/workflows/auto-merge-lessons.yml"])

    def test_workflows_wire_validate_content_and_allowlist(self) -> None:
        auto_merge = (ROOT / ".github" / "workflows" / "auto-merge-lessons.yml").read_text(
            encoding="utf-8"
        )
        deploy_pages = (ROOT / ".github" / "workflows" / "deploy-pages.yml").read_text(
            encoding="utf-8"
        )

        self.assertIn("python3 scripts/validate_lessons.py", auto_merge)
        self.assertIn("python3 scripts/validate_content.py", auto_merge)
        self.assertIn("lessons/*|concepts/*|narrative/*", auto_merge)

        self.assertIn("python3 scripts/validate_lessons.py", deploy_pages)
        self.assertIn("python3 scripts/validate_content.py", deploy_pages)
        self.assertIn("concepts/manifest.json", deploy_pages)
        self.assertIn("narrative/manifest.json", deploy_pages)


if __name__ == "__main__":
    unittest.main()
