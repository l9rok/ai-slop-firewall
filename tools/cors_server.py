"""Tiny CORS-enabled static server for injecting the detector into real pages.

Run from the project root:
  D:\\ii\\.venv\\Scripts\\python.exe tools/cors_server.py
Then fetch http://127.0.0.1:8766/src/shared/utils.js from a page's console
or a browser automation evaluate call.
"""
from __future__ import annotations

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt: str, *args) -> None:
        print("%s - %s" % (self.address_string(), fmt % args))


def main() -> None:
    handler = lambda *a, **kw: Handler(*a, directory=str(ROOT), **kw)  # noqa: E731
    server = ThreadingHTTPServer(("127.0.0.1", 8766), handler)
    print("CORS server: http://127.0.0.1:8766")
    server.serve_forever()


if __name__ == "__main__":
    main()
