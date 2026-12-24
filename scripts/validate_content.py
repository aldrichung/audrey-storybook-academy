#!/usr/bin/env python3
"""Validate concepts/ and narrative/ content for Audrey繪本學堂.

Zero third-party dependencies (Python standard library only).
"""

from __future__ import annotations

import argparse
import json
import re
import struct
import sys
import unicodedata
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent

ID_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

MAX_IMAGE_BYTES = 300 * 1024  # 300 KB
MAX_IMAGE_WIDTH = 1200  # 1200 px

ALLOWED_CATEGORIES = {
    "sky",
    "place",
    "transport",
    "occupation",
    "object",
    "food",
    "nature",
    "emotion",
}

ALLOWED_PHOTO_TYPES = {"real", "ai-photoreal"}

ALLOWED_LICENSES = {
    "CC0",
    "CC0 1.0",
    "CC BY",
    "CC BY 2.0",
    "CC BY 2.5",
    "CC BY 3.0",
    "CC BY 4.0",
    "CC BY-SA",
    "CC BY-SA 2.0",
    "CC BY-SA 2.5",
    "CC BY-SA 3.0",
    "CC BY-SA 4.0",
    "公有領域",
    "家長自行提供",
}

PUBLIC_LICENSES = ALLOWED_LICENSES - {"家長自行提供"}

ALLOWED_AUTO_MERGE_PREFIXES = ("lessons/", "concepts/", "narrative/")

ZHUYIN_PHONETICS = set("ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ")
ZHUYIN_TONES = set("ˊˇˋ˙")
ZHUYIN_CHARS = ZHUYIN_PHONETICS | ZHUYIN_TONES


def fail(errors: list[str], msg: str) -> None:
    errors.append(msg)


def is_allowed_license(license_value: Any) -> bool:
    return isinstance(license_value, str) and license_value.strip() in ALLOWED_LICENSES


def is_valid_source_url(url: Any, license_value: str) -> bool:
    if not isinstance(url, str):
        return False
    cleaned = url.strip()
    if not cleaned:
        return False
    if license_value in PUBLIC_LICENSES:
        return cleaned.startswith(("https://", "http://"))
    return cleaned.startswith(("https://", "http://", "local://", "parent://"))


def is_punctuation_or_space(ch: str) -> bool:
    """Return True if every character in ch is punctuation, whitespace, or symbol."""
    if not ch:
        return False
    return all(unicodedata.category(c)[0] in ("P", "Z", "S") for c in ch)


def contains_cjk(text: str) -> bool:
    for ch in text:
        code = ord(ch)
        if (
            0x4E00 <= code <= 0x9FFF
            or 0x3400 <= code <= 0x4DBF
            or 0xF900 <= code <= 0xFAFF
            or ch == "々"
        ):
            return True
    return False


def validate_zhuyin_string(z: str) -> tuple[bool, str]:
    """Validate a single MOE Taiwan Zhuyin string."""
    if z == "":
        return True, ""
    if not all(ch in ZHUYIN_CHARS for ch in z):
        return False, f"contains non-Zhuyin character(s): {z!r}"

    phonetics = [ch for ch in z if ch in ZHUYIN_PHONETICS]
    tones = [ch for ch in z if ch in ZHUYIN_TONES]
    if not phonetics:
        return False, f"missing Zhuyin phonetic symbol: {z!r}"
    if len(tones) > 1:
        return False, f"multiple tone marks in {z!r}"
    if tones:
        tone = tones[0]
        if tone == "˙" and not z.startswith("˙"):
            return False, f"neutral tone '˙' must be at start: {z!r}"
        if tone in ("ˊ", "ˇ", "ˋ") and not z.endswith(tone):
            return False, f"tone mark '{tone}' must be at end: {z!r}"
    return True, ""


def validate_zhuyin_chars(
    errors: list[str],
    context: str,
    text: Any,
    chars: Any,
) -> None:
    """Strictly verify text <-> chars Zhuyin alignment and MOE Taiwan rules."""
    if not isinstance(text, str) or not text.strip():
        fail(errors, f"{context}: text must be a non-empty string")
        return

    if not isinstance(chars, list) or not chars:
        fail(errors, f"{context}: missing or empty Zhuyin chars array")
        return

    joined_parts: list[str] = []
    for idx, item in enumerate(chars):
        if not isinstance(item, dict):
            fail(errors, f"{context}: chars[{idx}] must be an object")
            continue
        c = item.get("c")
        z = item.get("z")
        if not isinstance(c, str) or len(c) != 1:
            fail(errors, f"{context}: chars[{idx}].c must be a single-character string (got {c!r})")
            continue
        if not isinstance(z, str):
            fail(errors, f"{context}: chars[{idx}].z must be a string")
            continue

        joined_parts.append(c)

        if is_punctuation_or_space(c):
            if z != "":
                fail(
                    errors,
                    f"{context}: punctuation {c!r} at chars[{idx}] must have empty z (got {z!r})",
                )
        else:
            if contains_cjk(c) and z == "":
                fail(
                    errors,
                    f"{context}: CJK char {c!r} at chars[{idx}] must have non-empty Zhuyin z",
                )
            elif z != "":
                ok, reason = validate_zhuyin_string(z)
                if not ok:
                    fail(errors, f"{context}: invalid Zhuyin for {c!r} at chars[{idx}]: {reason}")

    joined = "".join(joined_parts)
    if joined != text:
        fail(errors, f"{context}: chars joined '{joined}' != text '{text}'")


def is_safe_relative_path(rel_path: Any) -> bool:
    if not isinstance(rel_path, str) or not rel_path.strip():
        return False
    if "\\" in rel_path:
        return False
    p = Path(rel_path)
    if p.is_absolute():
        return False
    if any(part in ("..", "") for part in rel_path.split("/")):
        return False
    return True


def _parse_png_dimensions(data: bytes) -> tuple[int, int] | None:
    if len(data) < 24:
        return None
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    if data[12:16] != b"IHDR":
        return None
    width, height = struct.unpack(">II", data[16:24])
    return width, height


def _parse_jpeg_dimensions(data: bytes) -> tuple[int, int] | None:
    if len(data) < 4 or data[:2] != b"\xff\xd8":
        return None
    offset = 2
    size = len(data)
    sof_markers = {
        0xC0, 0xC1, 0xC2, 0xC3,
        0xC5, 0xC6, 0xC7,
        0xC9, 0xCA, 0xCB,
        0xCD, 0xCE, 0xCF,
    }
    standalone_markers = {0x01, 0xD0, 0xD1, 0xD2, 0xD3, 0xD4, 0xD5, 0xD6, 0xD7, 0xD8, 0xD9}

    while offset < size:
        # Skip non-0xFF fill bytes before marker
        while offset < size and data[offset] != 0xFF:
            offset += 1
        while offset < size and data[offset] == 0xFF:
            offset += 1
        if offset >= size:
            break
        marker = data[offset]
        offset += 1

        if marker == 0xD9 or marker == 0xDA:  # EOI or SOS
            break
        if marker in standalone_markers:
            continue
        if offset + 2 > size:
            break
        seg_len = struct.unpack(">H", data[offset : offset + 2])[0]
        if seg_len < 2 or offset + seg_len > size:
            break
        if marker in sof_markers:
            if seg_len < 7:
                return None
            height, width = struct.unpack(">HH", data[offset + 3 : offset + 7])
            return width, height
        offset += seg_len
    return None


def _parse_webp_dimensions(data: bytes) -> tuple[int, int] | None:
    if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    chunk_type = data[12:16]
    if chunk_type == b"VP8X":
        width = 1 + int.from_bytes(data[24:27], "little")
        height = 1 + int.from_bytes(data[27:30], "little")
        return width, height
    if chunk_type == b"VP8 ":
        # Keyframe starts with 3-byte frame tag + 3-byte start code 0x9d 0x01 0x2a
        if len(data) < 30 or data[23:26] != b"\x9d\x01\x2a":
            return None
        raw_w, raw_h = struct.unpack("<HH", data[26:30])
        return raw_w & 0x3FFF, raw_h & 0x3FFF
    if chunk_type == b"VP8L":
        if len(data) < 25 or data[20] != 0x2F:
            return None
        bits = struct.unpack("<I", data[21:25])[0]
        width = (bits & 0x3FFF) + 1
        height = ((bits >> 14) & 0x3FFF) + 1
        return width, height
    return None


def get_image_dimensions(path: Path) -> tuple[int, int] | None:
    """Parse PNG, JPEG, or WebP dimensions using Python stdlib only."""
    try:
        data = path.read_bytes()
    except OSError:
        return None
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return _parse_png_dimensions(data)
    if data.startswith(b"\xff\xd8"):
        return _parse_jpeg_dimensions(data)
    if data.startswith(b"RIFF") and len(data) >= 12 and data[8:12] == b"WEBP":
        return _parse_webp_dimensions(data)
    return None


def validate_image_file(
    errors: list[str],
    context: str,
    base_dir: Path,
    rel_path: Any,
) -> None:
    if not is_safe_relative_path(rel_path):
        fail(errors, f"{context}: invalid image path {rel_path!r}")
        return
    full_path = base_dir / rel_path
    if not full_path.is_file():
        fail(errors, f"{context}: missing image file '{rel_path}'")
        return

    file_size = full_path.stat().st_size
    if file_size > MAX_IMAGE_BYTES:
        fail(
            errors,
            f"{context}: image '{rel_path}' exceeds {MAX_IMAGE_BYTES} bytes ({file_size} bytes)",
        )

    dims = get_image_dimensions(full_path)
    if dims is None:
        fail(errors, f"{context}: unsupported or corrupted image file '{rel_path}'")
        return
    width, height = dims
    if width <= 0 or height <= 0:
        fail(errors, f"{context}: invalid image dimensions {width}x{height} for '{rel_path}'")
    elif width > MAX_IMAGE_WIDTH:
        fail(
            errors,
            f"{context}: image '{rel_path}' width {width}px exceeds limit {MAX_IMAGE_WIDTH}px",
        )


def validate_exactly_one_correct(
    errors: list[str],
    context: str,
    items: Any,
    min_len: int = 2,
) -> None:
    if not isinstance(items, list) or len(items) < min_len:
        fail(errors, f"{context}: must be a list with at least {min_len} items")
        return
    correct_count = 0
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            fail(errors, f"{context}[{idx}]: must be an object")
            continue
        correct = item.get("correct")
        if not isinstance(correct, bool):
            fail(errors, f"{context}[{idx}]: 'correct' must be a boolean")
            continue
        if correct is True:
            correct_count += 1
    if correct_count != 1:
        fail(errors, f"{context}: must have exactly 1 correct option (found {correct_count})")


def validate_concepts(root: Path, errors: list[str]) -> set[str]:
    """Validate concepts/manifest.json and all concepts/<id>/concept.json files.

    Returns the set of valid concept IDs declared in manifest.
    """
    manifest_path = root / "concepts" / "manifest.json"
    if not manifest_path.is_file():
        fail(errors, "Missing concepts/manifest.json")
        return set()

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(errors, f"Invalid JSON in concepts/manifest.json: {exc}")
        return set()

    if not isinstance(manifest, dict):
        fail(errors, "concepts/manifest.json root must be a JSON object")
        return set()

    updated_at = manifest.get("updatedAt")
    if not isinstance(updated_at, str) or not updated_at.strip():
        fail(errors, "concepts/manifest.json missing non-empty 'updatedAt'")

    entries = manifest.get("concepts")
    if not isinstance(entries, list):
        fail(errors, "concepts/manifest.json must contain a 'concepts' list")
        return set()

    seen_ids: set[str] = set()
    loaded_concepts: list[tuple[str, dict[str, Any], Path, dict[str, Any]]] = []

    for idx, meta in enumerate(entries):
        if not isinstance(meta, dict):
            fail(errors, f"concepts/manifest.json concepts[{idx}] must be an object")
            continue
        cid = meta.get("id")
        if not isinstance(cid, str) or not ID_PATTERN.match(cid):
            fail(errors, f"concepts/manifest.json concepts[{idx}] invalid id: {cid!r}")
            continue
        if cid in seen_ids:
            fail(errors, f"Duplicate concept id in concepts/manifest.json: '{cid}'")
            continue
        seen_ids.add(cid)

        category = meta.get("category")
        if category not in ALLOWED_CATEGORIES:
            fail(errors, f"[concept:{cid}] Invalid category in manifest: {category!r}")

        word = meta.get("word")
        if not isinstance(word, str) or not word.strip():
            fail(errors, f"[concept:{cid}] Missing word in manifest")

        cover_rel = meta.get("coverImage")
        validate_image_file(errors, f"[concept:{cid}] manifest.coverImage", root, cover_rel)

        data_rel = meta.get("dataFile")
        if not is_safe_relative_path(data_rel):
            fail(errors, f"[concept:{cid}] Invalid dataFile path: {data_rel!r}")
            continue
        data_path = root / data_rel
        if not data_path.is_file():
            fail(errors, f"[concept:{cid}] Missing dataFile: '{data_rel}'")
            continue

        expected_dir = root / "concepts" / cid
        if data_path.parent.resolve() != expected_dir.resolve():
            fail(
                errors,
                f"[concept:{cid}] dataFile '{data_rel}' must reside inside 'concepts/{cid}/'",
            )

        try:
            concept = json.loads(data_path.read_text(encoding="utf-8"))
        except Exception as exc:
            fail(errors, f"[concept:{cid}] Invalid JSON in {data_rel}: {exc}")
            continue

        if not isinstance(concept, dict):
            fail(errors, f"[concept:{cid}] concept.json root must be an object")
            continue

        loaded_concepts.append((cid, meta, data_path.parent, concept))

    # Second pass: validate concept payloads (so contrast can verify against all seen_ids)
    for cid, meta, concept_dir, concept in loaded_concepts:
        prefix = f"[concept:{cid}]"
        if concept.get("id") != cid:
            fail(errors, f"{prefix} concept.json id mismatch: {concept.get('id')!r}")
        if concept.get("word") != meta.get("word"):
            fail(
                errors,
                f"{prefix} concept.json word mismatch: {concept.get('word')!r} != {meta.get('word')!r}",
            )
        category = concept.get("category")
        if category not in ALLOWED_CATEGORIES:
            fail(errors, f"{prefix} invalid category: {category!r}")
        elif category != meta.get("category"):
            fail(
                errors,
                f"{prefix} category mismatch with manifest: {category!r} != {meta.get('category')!r}",
            )

        # 1. word <-> chars
        validate_zhuyin_chars(errors, f"{prefix} word", concept.get("word"), concept.get("chars"))

        # 2. definition <-> definitionChars
        validate_zhuyin_chars(
            errors,
            f"{prefix} definition",
            concept.get("definition"),
            concept.get("definitionChars"),
        )

        # 3. photos (>= 2, credit/license/sourceUrl, allowlist, size & width)
        photos = concept.get("photos")
        if not isinstance(photos, list) or len(photos) < 2:
            fail(
                errors,
                f"{prefix} photos must contain at least 2 photos (found {len(photos) if isinstance(photos, list) else 'invalid'})",
            )
        else:
            for p_idx, photo in enumerate(photos):
                p_ctx = f"{prefix} photos[{p_idx}]"
                if not isinstance(photo, dict):
                    fail(errors, f"{p_ctx} must be an object")
                    continue
                validate_image_file(errors, p_ctx, concept_dir, photo.get("file"))

                credit = photo.get("credit")
                if not isinstance(credit, str) or not credit.strip():
                    fail(errors, f"{p_ctx}: missing required 'credit'")

                lic = photo.get("license")
                src_url = photo.get("sourceUrl")
                if not isinstance(lic, str) or not lic.strip():
                    fail(errors, f"{p_ctx}: missing required 'license'")
                    if not isinstance(src_url, str) or not src_url.strip():
                        fail(errors, f"{p_ctx}: missing required 'sourceUrl'")
                elif not is_allowed_license(lic):
                    fail(errors, f"{p_ctx}: license {lic!r} is not in allowlist")
                    if not isinstance(src_url, str) or not src_url.strip():
                        fail(errors, f"{p_ctx}: missing required 'sourceUrl'")
                else:
                    if not is_valid_source_url(src_url, lic.strip()):
                        fail(
                            errors,
                            f"{p_ctx}: missing or invalid 'sourceUrl' ({src_url!r}) for license {lic!r}",
                        )

                photo_type = photo.get("photoType", "real")
                if photo_type not in ALLOWED_PHOTO_TYPES:
                    fail(errors, f"{p_ctx}: invalid photoType {photo_type!r}")

                caption = photo.get("caption")
                caption_chars = photo.get("captionChars")
                if category == "emotion":
                    validate_zhuyin_chars(
                        errors,
                        f"{p_ctx} caption (required for emotion)",
                        caption,
                        caption_chars,
                    )
                elif caption_chars is not None:
                    validate_zhuyin_chars(errors, f"{p_ctx} caption", caption, caption_chars)

        # 4. contrast (>= 1, target id exists in manifest & directory, note <-> noteChars)
        contrasts = concept.get("contrast")
        if not isinstance(contrasts, list) or len(contrasts) < 1:
            fail(errors, f"{prefix} contrast must contain at least 1 contrast concept")
        else:
            for c_idx, contrast in enumerate(contrasts):
                c_ctx = f"{prefix} contrast[{c_idx}]"
                if not isinstance(contrast, dict):
                    fail(errors, f"{c_ctx} must be an object")
                    continue
                target_id = contrast.get("id")
                if not isinstance(target_id, str) or not target_id.strip():
                    fail(errors, f"{c_ctx}: missing target 'id'")
                elif target_id == cid:
                    fail(errors, f"{c_ctx}: contrast id cannot reference itself '{cid}'")
                elif target_id not in seen_ids or not (root / "concepts" / target_id / "concept.json").is_file():
                    fail(
                        errors,
                        f"{c_ctx}: contrast target concept '{target_id}' does not exist in concepts/manifest.json",
                    )
                validate_zhuyin_chars(
                    errors,
                    f"{c_ctx} note",
                    contrast.get("note"),
                    contrast.get("noteChars"),
                )

        # 5. useSentences (>= 2, exactly 1 correct, text <-> chars)
        use_sentences = concept.get("useSentences")
        validate_exactly_one_correct(errors, f"{prefix} useSentences", use_sentences, min_len=2)
        if isinstance(use_sentences, list):
            for s_idx, sent in enumerate(use_sentences):
                if not isinstance(sent, dict):
                    continue
                validate_zhuyin_chars(
                    errors,
                    f"{prefix} useSentences[{s_idx}]",
                    sent.get("text"),
                    sent.get("chars"),
                )

    return seen_ids


def validate_narrative(root: Path, valid_concept_ids: set[str], errors: list[str]) -> int:
    """Validate narrative/manifest.json and all narrative/<id>/scene.json files."""
    manifest_path = root / "narrative" / "manifest.json"
    if not manifest_path.is_file():
        fail(errors, "Missing narrative/manifest.json")
        return 0

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:
        fail(errors, f"Invalid JSON in narrative/manifest.json: {exc}")
        return 0

    if not isinstance(manifest, dict):
        fail(errors, "narrative/manifest.json root must be a JSON object")
        return 0

    updated_at = manifest.get("updatedAt")
    if not isinstance(updated_at, str) or not updated_at.strip():
        fail(errors, "narrative/manifest.json missing non-empty 'updatedAt'")

    scenes = manifest.get("scenes")
    if not isinstance(scenes, list):
        fail(errors, "narrative/manifest.json must contain a 'scenes' list")
        return 0

    seen_ids: set[str] = set()
    validated_count = 0

    for idx, meta in enumerate(scenes):
        if not isinstance(meta, dict):
            fail(errors, f"narrative/manifest.json scenes[{idx}] must be an object")
            continue
        sid = meta.get("id")
        if not isinstance(sid, str) or not ID_PATTERN.match(sid):
            fail(errors, f"narrative/manifest.json scenes[{idx}] invalid id: {sid!r}")
            continue
        if sid in seen_ids:
            fail(errors, f"Duplicate scene id in narrative/manifest.json: '{sid}'")
            continue
        seen_ids.add(sid)

        prefix = f"[scene:{sid}]"
        title = meta.get("title")
        if not isinstance(title, str) or not title.strip():
            fail(errors, f"{prefix} Missing title in manifest")

        validate_image_file(errors, f"{prefix} manifest.image", root, meta.get("image"))

        meta_concepts = meta.get("concepts")
        if not isinstance(meta_concepts, list):
            fail(errors, f"{prefix} manifest.concepts must be a list")
        else:
            for c_id in meta_concepts:
                if not isinstance(c_id, str) or c_id not in valid_concept_ids:
                    fail(
                        errors,
                        f"{prefix} manifest.concepts references unknown concept '{c_id}'",
                    )

        data_rel = meta.get("dataFile")
        if not is_safe_relative_path(data_rel):
            fail(errors, f"{prefix} Invalid dataFile path: {data_rel!r}")
            continue
        data_path = root / data_rel
        if not data_path.is_file():
            fail(errors, f"{prefix} Missing dataFile: '{data_rel}'")
            continue

        expected_dir = root / "narrative" / sid
        if data_path.parent.resolve() != expected_dir.resolve():
            fail(
                errors,
                f"{prefix} dataFile '{data_rel}' must reside inside 'narrative/{sid}/'",
            )

        try:
            scene = json.loads(data_path.read_text(encoding="utf-8"))
        except Exception as exc:
            fail(errors, f"{prefix} Invalid JSON in {data_rel}: {exc}")
            continue

        if not isinstance(scene, dict):
            fail(errors, f"{prefix} scene.json root must be an object")
            continue

        validated_count += 1
        scene_dir = data_path.parent

        if scene.get("id") != sid:
            fail(errors, f"{prefix} scene.json id mismatch: {scene.get('id')!r}")

        scene_title = scene.get("title")
        if not isinstance(scene_title, str) or not scene_title.strip():
            fail(errors, f"{prefix} missing non-empty 'title'")
        elif scene.get("titleChars") is not None:
            validate_zhuyin_chars(errors, f"{prefix} title", scene_title, scene.get("titleChars"))

        validate_image_file(errors, f"{prefix} image", scene_dir, scene.get("image"))

        if "imageLicense" in scene and scene["imageLicense"] is not None:
            img_lic = scene["imageLicense"]
            if not is_allowed_license(img_lic):
                fail(errors, f"{prefix} imageLicense {img_lic!r} is not in allowlist")
            elif "imageSourceUrl" in scene and not is_valid_source_url(
                scene.get("imageSourceUrl"), img_lic.strip()
            ):
                fail(
                    errors,
                    f"{prefix} invalid imageSourceUrl {scene.get('imageSourceUrl')!r} for imageLicense {img_lic!r}",
                )

        # concepts existence
        scene_concepts = scene.get("concepts")
        if not isinstance(scene_concepts, list):
            fail(errors, f"{prefix} 'concepts' must be a list")
        else:
            for c_id in scene_concepts:
                if not isinstance(c_id, str) or c_id not in valid_concept_ids:
                    fail(
                        errors,
                        f"{prefix} scene.concepts references unknown concept '{c_id}'",
                    )

        # q1 (Step 1 multiple choice questions)
        q1 = scene.get("q1")
        if not isinstance(q1, list) or len(q1) < 1:
            fail(errors, f"{prefix} q1 must be a non-empty list")
        else:
            for q_idx, question in enumerate(q1):
                q_ctx = f"{prefix} q1[{q_idx}]"
                if not isinstance(question, dict):
                    fail(errors, f"{q_ctx} must be an object")
                    continue
                prompt = question.get("prompt")
                if not isinstance(prompt, str) or not prompt.strip():
                    fail(errors, f"{q_ctx}: missing non-empty 'prompt'")
                elif question.get("promptChars") is not None:
                    validate_zhuyin_chars(
                        errors, f"{q_ctx} prompt", prompt, question.get("promptChars")
                    )
                options = question.get("options")
                validate_exactly_one_correct(errors, f"{q_ctx}.options", options, min_len=2)
                if isinstance(options, list):
                    for o_idx, opt in enumerate(options):
                        if not isinstance(opt, dict):
                            continue
                        t_val = opt.get("t")
                        if not isinstance(t_val, str) or not t_val.strip():
                            fail(errors, f"{q_ctx}.options[{o_idx}]: missing non-empty 't'")
                        elif opt.get("chars") is not None:
                            validate_zhuyin_chars(
                                errors, f"{q_ctx}.options[{o_idx}]", t_val, opt.get("chars")
                            )

        # sentenceChoice (Step 2 sentence selection)
        sc = scene.get("sentenceChoice")
        validate_exactly_one_correct(errors, f"{prefix} sentenceChoice", sc, min_len=2)
        if isinstance(sc, list):
            for sc_idx, opt in enumerate(sc):
                if not isinstance(opt, dict):
                    continue
                t_val = opt.get("t")
                if not isinstance(t_val, str) or not t_val.strip():
                    fail(errors, f"{prefix} sentenceChoice[{sc_idx}]: missing non-empty 't'")
                elif opt.get("chars") is not None:
                    validate_zhuyin_chars(
                        errors, f"{prefix} sentenceChoice[{sc_idx}]", t_val, opt.get("chars")
                    )

        # blocks (Step 3 sentence builder & Step 4 fill-in-the-blank)
        blocks = scene.get("blocks")
        if not isinstance(blocks, dict):
            fail(errors, f"{prefix} missing 'blocks' object")
        else:
            answer = blocks.get("answer")
            if not isinstance(answer, dict):
                fail(errors, f"{prefix} blocks.answer must be an object")
            for role in ("who", "where", "what"):
                choices = blocks.get(role)
                if (
                    not isinstance(choices, list)
                    or len(choices) < 1
                    or not all(isinstance(x, str) and x.strip() for x in choices)
                ):
                    fail(errors, f"{prefix} blocks.{role} must be a non-empty list of strings")
                    continue
                if isinstance(answer, dict):
                    ans_val = answer.get(role)
                    if not isinstance(ans_val, str) or not ans_val.strip():
                        fail(errors, f"{prefix} blocks.answer.{role} must be a non-empty string")
                    elif ans_val not in choices:
                        fail(
                            errors,
                            f"{prefix} blocks.answer.{role} ({ans_val!r}) must be one of blocks.{role}",
                        )

        # rubric (Step 5 Gemini scoring criteria)
        rubric = scene.get("rubric")
        if not isinstance(rubric, dict):
            fail(errors, f"{prefix} missing 'rubric' object")
        else:
            for role in ("who", "where", "what"):
                keywords = rubric.get(role)
                if (
                    not isinstance(keywords, list)
                    or len(keywords) < 1
                    or not all(isinstance(x, str) and x.strip() for x in keywords)
                ):
                    fail(errors, f"{prefix} rubric.{role} must be a non-empty list of strings")

    return validated_count


def check_allowlist_paths(changed_files: list[str]) -> list[str]:
    """Return any file paths outside the auto-merge content allowlist."""
    disallowed: list[str] = []
    for rel_path in changed_files:
        normalized = rel_path.strip()
        if not normalized:
            continue
        if not normalized.startswith(ALLOWED_AUTO_MERGE_PREFIXES):
            disallowed.append(normalized)
    return disallowed


def validate_all(root: Path = ROOT) -> tuple[list[str], int, int]:
    """Validate both concepts/ and narrative/ under root.

    Returns (errors, concept_count, scene_count).
    """
    errors: list[str] = []
    concept_ids = validate_concepts(root, errors)
    scene_count = validate_narrative(root, concept_ids, errors)
    return errors, len(concept_ids), scene_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate concepts/ and narrative/ content for Audrey繪本學堂."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=ROOT,
        help="Repository root directory (defaults to parent of scripts/)",
    )
    args = parser.parse_args(argv)

    errors, concept_count, scene_count = validate_all(args.root)
    if errors:
        print(f"[FAILED] Found {len(errors)} content validation error(s):")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(
        f"[OK] Validated {concept_count} concept(s) and {scene_count} narrative scene(s) cleanly with zero errors!"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
