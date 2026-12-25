#!/usr/bin/env python3
"""
Issue #28 Narrative Step 5 (Recording + Gemini Scorer + Parent Fallback + Settings)
Automated E2E Verification Runner at 1024x768.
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
        shutil.which("chromium-browser"),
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


def run_chrome_dump_dom(browser, url, budget_ms=14000):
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
        timeout=45,
    )
    if res.returncode != 0 and "<html" not in res.stdout.lower():
        raise RuntimeError(f"Chrome failed (rc={res.returncode}): {res.stderr[:400]}")
    return res.stdout


def extract_pre_json(dom_html, element_id):
    pattern = rf'<pre[^>]*id="{re.escape(element_id)}"[^>]*>(.*?)</pre>'
    match = re.search(pattern, dom_html, re.DOTALL | re.IGNORECASE)
    if not match:
        raise RuntimeError(f"Element #{element_id} not found in dumped DOM")
    raw = html.unescape(match.group(1)).strip()
    return json.loads(raw)


def capture_screenshot(browser, url, out_path, budget_ms=8000):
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
    subprocess.run(cmd, capture_output=True, text=True, timeout=35)
    if not out_file.exists() or out_file.stat().st_size == 0:
        raise RuntimeError(f"Failed to capture screenshot: {out_file}")


def run_suite(screenshot_dir=None):
    browser = find_browser()
    server, port = start_static_server()
    try:
        test_url = f"http://127.0.0.1:{port}/tests/test_narrative_step5_e2e.html"
        dom = run_chrome_dump_dom(browser, test_url, budget_ms=14000)
        summary = extract_pre_json(dom, "step5TestOutput")

        print(f"=== Issue #28 Narrative Step 5 E2E ({summary['passed']}/{summary['total']} passed) ===")
        for item in summary["checks"]:
            status = "PASS" if item["passed"] else "FAIL"
            extra = f" -> {item.get('error')}" if not item["passed"] else ""
            print(f"  [{status}] {item['name']}{extra}")
        if summary["failed"] > 0:
            return 1

        if screenshot_dir:
            sdir = Path(screenshot_dir)
            shot = sdir / "narrative_step5_e2e_1024x768.png"
            capture_screenshot(browser, f"{test_url}?preview=step5", shot, budget_ms=12000)
            print(f"\nScreenshot: {shot} | 階梯5自由說畫面")

        print("\nALL NARRATIVE STEP 5 (#28) TESTS PASSED!")
        return 0
    finally:
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(description="Run Issue #28 Narrative Step 5 E2E verification")
    parser.add_argument("--screenshot-dir", default=None, help="Optional directory to save 1024x768 screenshot")
    args = parser.parse_args()
    sys.exit(run_suite(screenshot_dir=args.screenshot_dir))


if __name__ == "__main__":
    main()
