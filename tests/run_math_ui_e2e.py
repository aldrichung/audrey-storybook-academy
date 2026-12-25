#!/usr/bin/env python3
"""
Issue #23 Automated 1024x768 Headless Chrome E2E Runner for Math Practice UI.
Verifies:
  - Mode registration & recommended level selection
  - Full 5-question round + retry 2 times then reveal & mark wrong
  - Zero getUserMedia / MediaRecorder / SpeechRecognition calls
  - AudreyProgress star persistence & play-again flow
  - All 8 question types visual rendering
  - 1024x768 layout (zero horizontal overflow & touch targets >= 48px)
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


def run_chrome_dump_dom(browser, url, budget_ms=10000):
    cmd = [
        browser,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1024,768",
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
        timeout=40,
    )
    if res.returncode != 0 and "<html" not in res.stdout.lower():
        raise RuntimeError(f"Chrome failed (rc={res.returncode}): {res.stderr[:400]}")
    return res.stdout


def capture_screenshot(browser, url, out_path, budget_ms=6000):
    out_file = Path(out_path)
    out_file.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        browser,
        "--headless=new",
        "--no-sandbox",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1024,768",
        "--hide-scrollbars",
        f"--virtual-time-budget={budget_ms}",
        f"--screenshot={str(out_file)}",
        url,
    ]
    subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if not out_file.exists() or out_file.stat().st_size == 0:
        raise RuntimeError(f"Failed to capture screenshot: {out_file}")


def run_suite(screenshot_dir=None):
    browser = find_browser()
    server, port = start_static_server()
    try:
        url = f"http://127.0.0.1:{port}/tests/e2e_math_ui.html"
        dom = run_chrome_dump_dom(browser, url, budget_ms=10000)
        match = re.search(
            r'<pre[^>]*id="mathE2eOutput"[^>]*>(.*?)</pre>',
            dom,
            re.DOTALL | re.IGNORECASE,
        )
        if not match:
            raise RuntimeError("Element #mathE2eOutput not found in dumped DOM")
        summary = json.loads(html.unescape(match.group(1)).strip())

        print(f"=== Math UI 1024x768 E2E ({summary['passed']}/{summary['total']} passed) ===")
        for item in summary["checks"]:
            status = "PASS" if item["passed"] else "FAIL"
            extra = f" -> {item.get('error')}" if not item["passed"] else ""
            print(f"  [{status}] {item['name']}{extra}")
        if summary["failed"] > 0:
            return 1

        if screenshot_dir:
            sdir = Path(screenshot_dir)
            level_shot = sdir / "math_level_select_1024x768.png"
            quiz_shot = sdir / "math_quiz_1024x768.png"
            capture_screenshot(browser, f"{url}?preview=level", level_shot, budget_ms=6000)
            capture_screenshot(browser, f"{url}?preview=quiz", quiz_shot, budget_ms=6000)
            print(f"[OK] Saved screenshots:\n  - {level_shot}\n  - {quiz_shot}")

        print("ALL MATH UI E2E TESTS PASSED!")
        return 0
    finally:
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(description="Run Math UI 1024x768 E2E tests")
    parser.add_argument("--screenshot-dir", default=None, help="Directory to save screenshot")
    args = parser.parse_args()
    sys.exit(run_suite(screenshot_dir=args.screenshot_dir))


if __name__ == "__main__":
    main()
