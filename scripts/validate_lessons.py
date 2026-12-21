#!/usr/bin/env python3
"""Validate all lessons and lessons/manifest.json for Audrey繪本學堂."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "lessons" / "manifest.json"

ALLOWED_SUBJECTS = {"zhuyin", "math", "story"}
ALLOWED_GAME_TYPES = {"bopomofo", "count", "add", "subtract", "compare", "pattern", "choice"}
ZHUYIN_CHARS = set("ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦˊˇˋ˙")


def fail(errors: list[str], msg: str) -> None:
    errors.append(msg)


def validate_zhuyin_string(z: str) -> bool:
    if z == "":
        return True
    return all(ch in ZHUYIN_CHARS for ch in z)


def main() -> int:
    errors: list[str] = []
    if not MANIFEST_PATH.exists():
        print(f"[ERROR] Missing {MANIFEST_PATH}")
        return 1

    try:
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"[ERROR] Invalid JSON in manifest.json: {exc}")
        return 1

    lessons = manifest.get("lessons")
    if not isinstance(lessons, list) or not lessons:
        fail(errors, "manifest.json must contain a non-empty 'lessons' list")
        lessons = []

    seen_ids: set[str] = set()
    seen_themes: set[str] = set()

    for idx, meta in enumerate(lessons):
        lid = meta.get("id", f"<index {idx}>")
        if lid in seen_ids:
            fail(errors, f"Duplicate lesson id in manifest: {lid}")
        seen_ids.add(lid)

        subject = meta.get("subject")
        if subject not in ALLOWED_SUBJECTS:
            fail(errors, f"[{lid}] Invalid subject: {subject}")

        theme = (meta.get("theme") or "").strip()
        if not theme:
            fail(errors, f"[{lid}] Missing theme in manifest")
        elif theme in seen_themes:
            fail(errors, f"[{lid}] Duplicate theme detected: '{theme}'")
        else:
            seen_themes.add(theme)

        cover_rel = meta.get("coverImage", "")
        if not cover_rel or not (ROOT / cover_rel).is_file():
            fail(errors, f"[{lid}] Missing coverImage file: {cover_rel}")

        data_rel = meta.get("dataFile", "")
        data_path = ROOT / data_rel
        if not data_rel or not data_path.is_file():
            fail(errors, f"[{lid}] Missing dataFile: {data_rel}")
            continue

        try:
            lesson = json.loads(data_path.read_text(encoding="utf-8"))
        except Exception as exc:
            fail(errors, f"[{lid}] Invalid JSON in {data_rel}: {exc}")
            continue

        if lesson.get("id") != lid:
            fail(errors, f"[{lid}] lesson.json id mismatch: {lesson.get('id')}")
        if lesson.get("subject") != subject:
            fail(errors, f"[{lid}] lesson.json subject mismatch: {lesson.get('subject')}")

        for img_field in ("coverImage", "medalImage"):
            rel = lesson.get(img_field, "")
            if not rel or not (ROOT / rel).is_file():
                fail(errors, f"[{lid}] Missing {img_field}: {rel}")

        # Validate titleChars
        title_chars = lesson.get("titleChars", [])
        if title_chars:
            joined_title = "".join(item.get("c", "") for item in title_chars)
            if joined_title != lesson.get("title", ""):
                fail(errors, f"[{lid}] titleChars '{joined_title}' != title '{lesson.get('title')}'")
            for item in title_chars:
                if not validate_zhuyin_string(item.get("z", "")):
                    fail(errors, f"[{lid}] Invalid Zhuyin in titleChars: {item}")

        pages = lesson.get("pages", [])
        is_story = subject == "story"
        if is_story:
            page_ok = isinstance(pages, list) and len(pages) >= 1
        else:
            page_ok = isinstance(pages, list) and len(pages) == 4
        if not page_ok:
            fail(errors, f"[{lid}] Invalid page count: {len(pages) if isinstance(pages, list) else 'invalid'} (story: any number of pages, others: exactly 4)")
            continue

        for p_idx, page in enumerate(pages, start=1):
            p_img = page.get("image", "")
            if not p_img or not (ROOT / p_img).is_file():
                fail(errors, f"[{lid}] Page {p_idx} missing image: {p_img}")

            sentences = page.get("sentences", [])
            if not isinstance(sentences, list) or len(sentences) < 1:
                fail(errors, f"[{lid}] Page {p_idx} must have at least 1 sentence")
            for s in sentences:
                s_id = s.get("id", "?")
                text = s.get("text", "")
                chars = s.get("chars", [])
                joined = "".join(ch.get("c", "") for ch in chars)
                if joined != text:
                    fail(errors, f"[{lid}] Page {p_idx} ({s_id}): chars '{joined}' != text '{text}'")
                for ch in chars:
                    if not validate_zhuyin_string(ch.get("z", "")):
                        fail(errors, f"[{lid}] Page {p_idx} ({s_id}): invalid Zhuyin {ch}")

            game = page.get("game")
            if is_story:
                if game is not None:
                    fail(errors, f"[{lid}] Page {p_idx}: story lessons must not have a game")
                continue
            if not isinstance(game, dict):
                fail(errors, f"[{lid}] Page {p_idx} missing game object")
                continue
            gtype = game.get("type")
            if gtype not in ALLOWED_GAME_TYPES:
                fail(errors, f"[{lid}] Page {p_idx} invalid game.type: {gtype}")
            options = game.get("options", [])
            if not isinstance(options, list) or len(options) < 2:
                fail(errors, f"[{lid}] Page {p_idx} game must have at least 2 options")
            else:
                correct_count = sum(1 for o in options if o.get("correct") is True)
                if correct_count != 1:
                    fail(errors, f"[{lid}] Page {p_idx} game must have exactly 1 correct option (found {correct_count})")

    if errors:
        print(f"[FAILED] Found {len(errors)} validation error(s):")
        for e in errors:
            print(f"  - {e}")
        return 1

    print(f"[OK] Validated {len(lessons)} lesson(s) cleanly with zero errors!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
