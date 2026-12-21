#!/usr/bin/env python3
"""Import an AI-generated storybook (format audrey-storybook/1) into Audrey繪本學堂.

Usage:
    python scripts/import_book.py <book-folder | book.zip> [--date YYYY-MM-DD] [--force] [--dry-run]

The book folder (or zip) must contain `book.json` plus the page images it references.
The importer will:
  1. validate the book,
  2. split each page's text into short read-aloud segments (at ， 。 ！ ？ 、 ； ： and spaces),
  3. add full-text Bopomofo (注音) automatically (override with `字[ㄗㄨˋ]` or `zhuyinOverrides`),
  4. copy / convert images to lessons/<id>/assets/pageN.jpg,
  5. write lessons/<id>/lesson.json and update lessons/manifest.json.

Requires: pip install pypinyin   (and optionally: pip install pillow  to convert PNG/WebP and resize)
See STORYBOOK_FORMAT.md for the book.json specification.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LESSONS_DIR = ROOT / "lessons"
MANIFEST_PATH = LESSONS_DIR / "manifest.json"

FORMAT_ID = "audrey-storybook/1"
ZHUYIN_CHARS = set("ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦˊˇˋ˙")
SEGMENT_END = set("，。！？、；：,.!?;:…")
OPENING_QUOTES = set("「『（(“‘")
CLOSING_QUOTES = set("」』）)”’")
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_SEGMENT_CHARS = 32  # warn when a read-aloud card is longer than this
MIN_CARD_CHARS = 16
MAX_CARD_CHARS = 28
TARGET_PAGE_CHARS = 100


class ImportError_(Exception):
    pass


def tw_today() -> str:
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")


def is_cjk(ch: str) -> bool:
    return "\u4e00" <= ch <= "\u9fff" or "\u3400" <= ch <= "\u4dbf"


# ---------------------------------------------------------------- Zhuyin
def make_zhuyin_engine(overrides: dict[str, str]):
    try:
        from pypinyin import Style, lazy_pinyin
    except ImportError:
        raise ImportError_("缺少 pypinyin，請先執行：pip install pypinyin")

    def normalize(z: str) -> str:
        z = z.strip()
        if z.endswith("˙"):  # neutral tone mark goes in front
            z = "˙" + z[:-1]
        return z

    def convert(text: str) -> list[str]:
        """Return one zhuyin string per character of text ('' for non-Chinese)."""
        items = lazy_pinyin(text, style=Style.BOPOMOFO, errors=lambda s: list(s))
        out = [normalize(x) if (len(x) >= 1 and all(c in ZHUYIN_CHARS for c in x)) else "" for x in items]
        if len(out) != len(text):
            raise ImportError_(f"注音轉換長度不符：{text!r}")
        return out

    return convert


# ---------------------------------------------------------------- Text handling
INLINE_OVERRIDE_RE = re.compile(r"(.)\[([ㄅ-ㄩˊˇˋ˙]+)\]")


def extract_inline_overrides(text: str) -> tuple[str, dict[int, str]]:
    """Turn '我們去銀行[ㄏㄤˊ]。' style hints into clean text + {index: zhuyin}."""
    clean: list[str] = []
    forced: dict[int, str] = {}
    pos = 0
    for m in INLINE_OVERRIDE_RE.finditer(text):
        clean.append(text[pos : m.start()])
        base_len = sum(len(c) for c in clean)
        clean.append(m.group(1))
        forced[base_len] = m.group(2)
        pos = m.end()
    clean.append(text[pos:])
    return "".join(clean), forced


def split_segments(text: str) -> list[str]:
    """Split page text into short read-aloud segments.

    Break after ， 。 ！ ？ 、 ； ： (punctuation stays with the segment) and at spaces/newlines.
    """
    segments: list[str] = []
    buf = ""
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch.isspace():
            if buf.strip():
                segments.append(buf)
            buf = ""
        else:
            buf += ch
            if ch in SEGMENT_END:
                # absorb repeated end punctuation and closing quotes (e.g. ！！ 」)
                while i + 1 < n and (text[i + 1] in SEGMENT_END or text[i + 1] in CLOSING_QUOTES):
                    i += 1
                    buf += text[i]
                segments.append(buf)
                buf = ""
        i += 1
    if buf.strip():
        segments.append(buf)

    # merge segments that are punctuation-only into the previous one
    merged: list[str] = []
    for seg in segments:
        if merged and not any(is_cjk(c) or c.isalnum() for c in seg):
            merged[-1] += seg
        else:
            merged.append(seg)
    return merged


# Common read-aloud fixes (pypinyin picks the dictionary reading, children's books need the particle reading).
ZHE_EXCEPTIONS = ("睡著", "著急", "著涼", "著火", "著名", "著作", "顯著", "找著", "猜著", "碰著", "著迷")
PHRASE_FIXES = [
    ("睡著", 1, "ㄓㄠˊ"), ("找著", 1, "ㄓㄠˊ"), ("猜著", 1, "ㄓㄠˊ"), ("著急", 0, "ㄓㄠˊ"), ("著涼", 0, "ㄓㄠˊ"),
    ("著火", 0, "ㄓㄠˊ"), ("長長", 0, "ㄔㄤˊ"), ("長長", 1, "ㄔㄤˊ"), ("長長", 1, "ㄔㄤˊ"),
]
RISKY_HETERONYMS = set("著行長得樂重還為背數都和教降傳")


def merge_segments(segs: list[str], min_chars: int = 16, max_chars: int = 28) -> list[str]:
    """Combine short clauses so each read-aloud card holds a comfortable amount of text."""
    out: list[str] = []
    buf = ""
    for seg in segs:
        if buf and len(buf) + len(seg) > max_chars:
            out.append(buf)
            buf = ""
        buf += seg
        if len(buf) >= min_chars and not buf.endswith(("：", ":")):
            out.append(buf)
            buf = ""
    if buf:
        if out and len(buf) < min_chars // 2 and len(out[-1]) + len(buf) <= max_chars + 6:
            out[-1] += buf
        else:
            out.append(buf)
    return out


def build_chars(text: str, convert, overrides: dict[str, str], forced: dict[int, str] | None = None):
    zs = convert(text)
    for phrase, off, z in PHRASE_FIXES:
        start = text.find(phrase)
        while start != -1:
            zs[start + off] = z
            start = text.find(phrase, start + 1)
    for idx, c in enumerate(text):
        if c == "著" and idx > 0 and is_cjk(text[idx - 1]):
            in_exception = any(
                text[idx - w.index("著") : idx - w.index("著") + len(w)] == w
                for w in ZHE_EXCEPTIONS
                if idx - w.index("著") >= 0
            )
            if not in_exception:
                zs[idx] = "˙ㄓㄜ"
    chars = []
    for idx, (c, z) in enumerate(zip(text, zs)):
        if forced and idx in forced:
            z = forced[idx]
        elif c in overrides:
            z = overrides[c]
        if not is_cjk(c) and not (c in overrides or (forced and idx in forced)):
            z = ""
        chars.append({"c": c, "z": z})
    return chars


# ---------------------------------------------------------------- Images
def process_image(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        from PIL import Image
    except ImportError:
        if src.suffix.lower() in {".jpg", ".jpeg"}:
            shutil.copyfile(src, dst)
            return
        raise ImportError_(f"{src.name} 不是 JPG，轉檔需要 Pillow：pip install pillow")
    with Image.open(src) as im:
        im = im.convert("RGB")
        max_w = 1600
        if im.width > max_w:
            im = im.resize((max_w, round(im.height * max_w / im.width)))
        im.save(dst, "JPEG", quality=88, optimize=True)


# ---------------------------------------------------------------- Main import
def load_book(src: Path, tmp: Path) -> tuple[dict, Path]:
    if src.is_file() and src.suffix.lower() == ".zip":
        with zipfile.ZipFile(src) as zf:
            zf.extractall(tmp)
        candidates = [p.parent for p in tmp.rglob("book.json")]
        if not candidates:
            raise ImportError_("zip 內找不到 book.json")
        folder = candidates[0]
    elif src.is_dir():
        folder = src
    else:
        raise ImportError_(f"找不到來源：{src}")
    book_path = folder / "book.json"
    if not book_path.is_file():
        raise ImportError_(f"{folder} 內沒有 book.json")
    try:
        book = json.loads(book_path.read_text(encoding="utf-8-sig"))
    except json.JSONDecodeError as exc:
        raise ImportError_(f"book.json 不是合法 JSON：{exc}")
    return book, folder


def check_book(book: dict, folder: Path) -> list[str]:
    errors: list[str] = []
    if book.get("format") != FORMAT_ID:
        errors.append(f'format 必須是 "{FORMAT_ID}"')
    if book.get("subject", "story") not in {"story"}:
        errors.append('目前匯入器只支援 subject: "story"')
    for key in ("title", "slug"):
        if not str(book.get(key, "")).strip():
            errors.append(f"缺少欄位：{key}")
    slug = str(book.get("slug", ""))
    if slug and not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,40}", slug):
        errors.append("slug 只能用小寫英文、數字與 -（例如 bunny-moon-boat）")
    pages = book.get("pages")
    if not isinstance(pages, list) or not (2 <= len(pages) <= 20):
        errors.append("pages 必須是 2～20 頁的陣列")
        return errors
    for i, p in enumerate(pages, 1):
        text = str(p.get("text", "")).strip()
        if not text:
            errors.append(f"第 {i} 頁缺少 text")
        img = p.get("image", "")
        img_path = folder / img if img else None
        if not img or not img_path.is_file():
            errors.append(f"第 {i} 頁圖片不存在：{img!r}")
        elif img_path.suffix.lower() not in IMAGE_EXTS:
            errors.append(f"第 {i} 頁圖片格式不支援：{img}")
    return errors


def import_book(src: Path, date: str, force: bool, dry_run: bool) -> int:
    with tempfile.TemporaryDirectory() as td:
        book, folder = load_book(src, Path(td))
        errors = check_book(book, folder)
        if errors:
            print("[FAILED] book.json 有問題，請修正後再匯入（可把下列訊息貼回給 AI 請它修正）：")
            for e in errors:
                print(f"  - {e}")
            return 1

        overrides = {k: v for k, v in (book.get("zhuyinOverrides") or {}).items() if k and v}
        for k, v in overrides.items():
            if not all(c in ZHUYIN_CHARS for c in v):
                print(f"[FAILED] zhuyinOverrides 的注音不合法：{k} -> {v}")
                return 1
        convert = make_zhuyin_engine(overrides)

        slug = book["slug"]
        lesson_id = f"{date}-story-{slug}"
        lesson_dir = LESSONS_DIR / lesson_id
        if lesson_dir.exists() and not force:
            print(f"[FAILED] {lesson_id} 已存在；若要覆蓋請加 --force")
            return 1

        warnings: list[str] = []
        pages_out = []
        for pi, page in enumerate(book["pages"], 1):
            raw_text = str(page["text"]).strip()
            clean_text, forced = extract_inline_overrides(raw_text)
            plain_len = sum(1 for c in clean_text if is_cjk(c))
            if plain_len > TARGET_PAGE_CHARS * 1.6:
                warnings.append(f"第 {pi} 頁共 {plain_len} 字，偏多（建議約 {TARGET_PAGE_CHARS} 字）")

            sentences = []
            offset = 0
            # keep forced-override indices aligned with segments
            for si, seg in enumerate(merge_segments(split_segments(clean_text), MIN_CARD_CHARS, MAX_CARD_CHARS), 1):
                start = clean_text.index(seg.strip()[0], offset) if seg.strip() else offset
                seg_forced = {idx - start: z for idx, z in forced.items() if start <= idx < start + len(seg)}
                offset = start + len(seg)
                if len(seg) > MAX_SEGMENT_CHARS:
                    warnings.append(f"第 {pi} 頁第 {si} 段較長（{len(seg)} 字）：{seg}（可在文字中加逗號或空白分段）")
                sentences.append(
                    {"id": f"p{pi}s{si}", "text": seg, "chars": build_chars(seg, convert, overrides, seg_forced)}
                )
            pages_out.append(
                {
                    "id": pi,
                    "tag": page.get("tag") or f"第 {pi} 頁",
                    "image": f"lessons/{lesson_id}/assets/page{pi}.jpg",
                    "sentences": sentences,
                }
            )

        title = book["title"].strip()
        char_name = (book.get("characterName") or "").strip()
        main_char = (book.get("mainCharacter") or char_name or "故事主角").strip()
        emoji = book.get("characterEmoji") or "📚"
        lesson = {
            "id": lesson_id,
            "date": date,
            "subject": "story",
            "title": title,
            "subtitle": book.get("subtitle") or "5～6 歲專屬・說故事繪本",
            "badge": f"{emoji} 說故事課",
            "theme": (book.get("theme") or title).strip(),
            "mainCharacter": main_char,
            "characterName": char_name or main_char,
            "characterEmoji": emoji,
            "setting": book.get("setting") or "",
            "focusTags": book.get("tags") or ["說故事", "跟讀"],
            "description": book.get("description") or f"一起聽《{title}》的故事，再一句一句跟著念吧！",
            "features": ["📚 完整注音故事", "🔊 聽老師念", "🎤 分段跟讀錄音", "⭐ 收集星星"],
            "coverImage": f"lessons/{lesson_id}/assets/page1.jpg",
            "medalImage": f"lessons/{lesson_id}/assets/page{len(pages_out)}.jpg",
            "medalRibbon": book.get("medalRibbon") or f"{emoji} 故事小達人 ✨",
            "celebrationSpeech": book.get("celebrationSpeech")
            or f"太棒了！Audrey 把《{title}》從頭念到尾，真是故事小達人！",
            "praiseLines": book.get("praiseLines")
            or ["念得好清楚喔！", "聲音好好聽，再念一句！", "Audrey 超級棒的！", "故事越念越好聽了！"],
            "parentSummaryPoints": book.get("parentSummaryPoints")
            or ["故事閱讀：逐句聽讀、分段跟讀錄音，練習注音拼讀與語感。"],
            "titleChars": build_chars(title, convert, overrides),
            "pages": pages_out,
        }

        manifest_entry = {
            "id": lesson_id,
            "date": date,
            "subject": "story",
            "title": title,
            "subtitle": lesson["subtitle"],
            "badge": lesson["badge"],
            "theme": lesson["theme"],
            "mainCharacter": main_char,
            "setting": lesson["setting"],
            "focusTags": lesson["focusTags"],
            "coverImage": lesson["coverImage"],
            "dataFile": f"lessons/{lesson_id}/lesson.json",
            "pageCount": len(pages_out),
        }

        total_segments = sum(len(p["sentences"]) for p in pages_out)
        print(f"《{title}》：{len(pages_out)} 頁、{total_segments} 個跟讀段落")
        for w in warnings:
            print(f"[WARN] {w}")
        risky = sorted({c for p in book["pages"] for c in str(p["text"]) if c in RISKY_HETERONYMS and c not in overrides})
        if risky:
            print(f"[NOTE] 含容易讀錯的多音字：{''.join(risky)}。請確認注音；要修正可在文字寫成 字[注音]，或加入 zhuyinOverrides。")
        if dry_run:
            print("[DRY-RUN] 未寫入任何檔案")
            for p in pages_out:
                for s in p["sentences"]:
                    print(f"  {s['id']}: {s['text']}  |  " + " ".join(c["z"] for c in s["chars"] if c["z"]))
            return 0

        if lesson_dir.exists():
            shutil.rmtree(lesson_dir)
        for pi, page in enumerate(book["pages"], 1):
            process_image(folder / page["image"], lesson_dir / "assets" / f"page{pi}.jpg")
        (lesson_dir / "lesson.json").write_text(json.dumps(lesson, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        manifest["lessons"] = [m for m in manifest["lessons"] if m["id"] != lesson_id]
        manifest["lessons"].append(manifest_entry)
        manifest["updatedAt"] = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
        MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"[OK] 已匯入 {lesson_id}")
    check = subprocess.run([sys.executable, str(ROOT / "scripts" / "validate_lessons.py")])
    return check.returncode


def main() -> int:
    ap = argparse.ArgumentParser(description="匯入 AI 產生的繪本 (audrey-storybook/1)")
    ap.add_argument("source", help="書本資料夾或 zip（內含 book.json 與圖片）")
    ap.add_argument("--date", default=tw_today(), help="上架日期 YYYY-MM-DD（預設今天，台北時間）")
    ap.add_argument("--force", action="store_true", help="同 id 已存在時覆蓋")
    ap.add_argument("--dry-run", action="store_true", help="只預覽分段與注音，不寫檔")
    args = ap.parse_args()
    try:
        return import_book(Path(args.source), args.date, args.force, args.dry_run)
    except ImportError_ as exc:
        print(f"[FAILED] {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
