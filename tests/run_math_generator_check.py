#!/usr/bin/env python3
"""
Local Headless Chrome verification runner for js/math/generator.js and adaptive.js.
Runs the exact same ES modules (L1~L7 1000x random tests + 4 new types + weakTypes + adaptive L1~L7)
in environments where Node.js is not installed locally.
"""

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


def run_check():
    browser = find_browser()
    server, port = start_static_server()
    try:
        url = f"http://127.0.0.1:{port}/tests/test_math_generator.html"
        cmd = [
            browser,
            "--headless=new",
            "--no-sandbox",
            "--disable-gpu",
            "--no-first-run",
            "--no-default-browser-check",
            "--virtual-time-budget=15000",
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
        match = re.search(
            r'<pre[^>]*id="mathTestOutput"[^>]*>(.*?)</pre>',
            res.stdout,
            re.DOTALL | re.IGNORECASE,
        )
        if not match:
            raise RuntimeError(f"Output element not found. stderr={res.stderr[:400]}")
        summary = json.loads(html.unescape(match.group(1)).strip())
        print(f"=== Math Generator Browser Check ({summary['passed']}/{summary['total']} passed) ===")
        for item in summary["results"]:
            status = "PASS" if item["passed"] else "FAIL"
            extra = f" -> {item.get('error')}" if not item["passed"] else ""
            print(f"  [{status}] {item['name']}{extra}")
        return 0 if summary["failed"] == 0 else 1
    finally:
        server.shutdown()


if __name__ == "__main__":
    sys.exit(run_check())
