#!/usr/bin/env python3
"""Serve the MBE Drill app on the local network so it can be opened from an iPhone.

Usage: python3 serve.py [port]
"""
import http.server
import socket
import sys
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
ROOT = Path(__file__).resolve().parent


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        # Prevent aggressive caching of app.js / data during active development.
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        super().end_headers()


if __name__ == "__main__":
    ip = lan_ip()
    print(f"MBE Drill running.")
    print(f"  On this Mac:   http://localhost:{PORT}")
    print(f"  On your iPhone (same Wi-Fi): http://{ip}:{PORT}")
    print(f"  Then in Safari: Share -> Add to Home Screen.")
    print("Press Ctrl+C to stop.")
    http.server.ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
