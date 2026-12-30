#!/usr/bin/env python3
"""
Issue #58 Automated Headless Chrome E2E Runner for Math Practice UI (L1~L7 & Ten-Frame).
Verifies at BOTH 1024x768 (tablet landscape) and 390x844 (mobile portrait):
  - Dynamic L1~L7 level selection menu (no hardcoded cap 5)
  - Full 5-question round + retry 2 times then reveal + zero forbidden "錯"
  - All 4 new ten-frame manipulatives (pack-ten / ten-plus / make-ten / bridge-ten)
  - Mid-animation direct-answer race condition guard
  - L3/L4 sealed ten-frame default + "👀 打開盒子數數看" toggle
  - All 12 question types visual rendering (incl. L7 SVG clock)
  - Zero getUserMedia / MediaRecorder / SpeechRecognition calls & 0 console errors
  - Zero horizontal overflow & touch targets >= 48px
  - Optional screenshots via --screenshot-dir
"""

import argparse
import functools
import html
import http.server
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VIEWPORTS = [(1024, 768, "tablet"), (390, 844, "mobile")]


def find_browser():
    candidates = [
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chrome"),
    ]
    for path in candidates:
        if path and os.path.exists(path):
            return path
    raise RuntimeError("No Chromium/Chrome/Edge executable found")


def start_static_server():
    class QuietHandler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, format, *args):
            pass

    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port


def run_chrome_dump_dom(browser, url, width, height, budget_ms=16000):
    cmd = [
        browser,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        f"--window-size={width},{height}",
        f"--virtual-time-budget={budget_ms}",
        "--dump-dom",
        url,
    ]
    res = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=50,
    )
    if res.returncode != 0 and "<html" not in res.stdout.lower():
        raise RuntimeError(f"Chrome failed (rc={res.returncode}): {res.stderr[:400]}")
    return res.stdout


def capture_screenshot(browser, url, out_path, width, height, budget_ms=7000):
    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        browser,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        f"--window-size={width},{height}",
        "--hide-scrollbars",
        f"--virtual-time-budget={budget_ms}",
        f"--screenshot={str(out_file)}",
        url,
    ]
    subprocess.run(cmd, capture_output=True, text=True, timeout=35)
    if not out_file.exists() or out_file.stat().st_size == 0:
        raise RuntimeError(f"Failed to capture screenshot: {out_file}")


def run_suite(screenshot_dir=None):
    browser = find_browser()
    server, port = start_static_server()
    any_failed = False
    try:
        base_url = f"http://127.0.0.1:{port}/tests/e2e_math_ui.html"
        for width, height, label in VIEWPORTS:
            url = f"{base_url}?width={width}&height={height}"
            dom = run_chrome_dump_dom(browser, url, width, height, budget_ms=16000)
            match = re.search(
                r'<pre[^>]*id="mathE2eOutput"[^>]*>(.*?)</pre>',
                dom,
                re.DOTALL | re.IGNORECASE,
            )
            if not match:
                raise RuntimeError(f"Element #mathE2eOutput not found for {width}x{height}")
            summary = json.loads(html.unescape(match.group(1)).strip())

            print(
                f"=== Math UI {width}x{height} ({label}) E2E ({summary['passed']}/{summary['total']} passed) ==="
            )
            for item in summary["checks"]:
                status = "PASS" if item["passed"] else "FAIL"
                extra = f" -> {item.get('error')}" if not item["passed"] else ""
                print(f"  [{status}] {item['name']}{extra}")
            if summary["failed"] > 0:
                any_failed = True

        if any_failed:
            return 1

        if screenshot_dir:
            sdir = Path(screenshot_dir)
            shots = [
                ("math_level_select_1024x768.png", f"{base_url}?width=1024&height=768&preview=level", 1024, 768),
                ("math_l5_bridge_1024x768.png", f"{base_url}?width=1024&height=768&preview=l5", 1024, 768),
                ("math_l2_mobile_390x844.png", f"{base_url}?width=390&height=844&preview=l2", 390, 844),
            ]
            print("[OK] Saving screenshots:")
            for fname, surl, w, h in shots:
                out = sdir / fname
                capture_screenshot(browser, surl, out, w, h, budget_ms=7000)
                print(f"  - {out}")

        print("ALL MATH UI E2E TESTS PASSED!")
        return 0
    finally:
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(description="Run Math UI L1~L7 E2E tests (1024x768 & 390x844)")
    parser.add_argument("--screenshot-dir", default=None, help="Directory to save screenshots")
    args = parser.parse_args()
    sys.exit(run_suite(screenshot_dir=args.screenshot_dir))


if __name__ == "__main__":
    main()
