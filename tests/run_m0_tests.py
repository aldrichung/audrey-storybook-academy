#!/usr/bin/env python3
"""
M0 Automated Verification Runner (Zero third-party dependencies).
Uses local Python HTTP server + Headless Chrome/Edge (--dump-dom / --screenshot):
  1. Unit & integration tests: tests/test_m0_modules.html
  2. Real app E2E at 1024x768: tests/e2e_harness.html
     - Legacy localStorage (v1) auto-migration -> audrey.progress.v2
     - 1024x768 layout & touch target validation (no horizontal overflow)
     - Stub mode registration, mount & unmount lifecycle (back btn + logo)
     - Existing storybook lesson regression (home -> cover -> story -> star -> back)
  3. Optional 1024x768 screenshots via --screenshot-dir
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


def run_chrome_dump_dom(browser, url, budget_ms=6000):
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
        timeout=30,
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


def capture_screenshot(browser, url, out_path, budget_ms=5000):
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
        # Part 1: Unit & Integration Tests
        unit_url = f"http://127.0.0.1:{port}/tests/test_m0_modules.html"
        unit_dom = run_chrome_dump_dom(browser, unit_url, budget_ms=4000)
        unit_summary = extract_pre_json(unit_dom, "testOutput")

        print(f"=== Part 1: Unit & Integration Tests ({unit_summary['passed']}/{unit_summary['total']} passed) ===")
        for item in unit_summary["results"]:
            status = "PASS" if item["passed"] else "FAIL"
            extra = f" -> {item.get('error')}" if not item["passed"] else ""
            print(f"  [{status}] {item['name']}{extra}")
        if unit_summary["failed"] > 0:
            return 1

        # Part 2: Real App E2E at 1024x768
        e2e_url = f"http://127.0.0.1:{port}/tests/e2e_harness.html"
        e2e_dom = run_chrome_dump_dom(browser, e2e_url, budget_ms=8000)
        e2e_summary = extract_pre_json(e2e_dom, "e2eOutput")

        print(f"\n=== Part 2: 1024x768 Real App E2E ({e2e_summary['passed']}/{e2e_summary['total']} passed) ===")
        for item in e2e_summary["checks"]:
            status = "PASS" if item["passed"] else "FAIL"
            extra = f" -> {item.get('error')}" if not item["passed"] else ""
            print(f"  [{status}] {item['name']}{extra}")
        if e2e_summary["failed"] > 0:
            return 1

        # Part 3: Optional 1024x768 UI Screenshots
        if screenshot_dir:
            sdir = Path(screenshot_dir)
            home_shot = sdir / "home_1024x768.png"
            stub_shot = sdir / "home_with_stub_1024x768.png"
            capture_screenshot(browser, f"http://127.0.0.1:{port}/index.html", home_shot)
            capture_screenshot(browser, f"http://127.0.0.1:{port}/index.html?stub=1", stub_shot)
            print(f"\n[OK] Captured 1024x768 screenshots:")
            print(f"  - {home_shot}")
            print(f"  - {stub_shot}")

        print("\nALL M0 TESTS PASSED!")
        return 0
    finally:
        server.shutdown()


def main():
    parser = argparse.ArgumentParser(description="Run M0 unit & E2E verification")
    parser.add_argument("--screenshot-dir", default=None, help="Directory to save 1024x768 screenshots")
    args = parser.parse_args()
    sys.exit(run_suite(screenshot_dir=args.screenshot_dir))


if __name__ == "__main__":
    main()
