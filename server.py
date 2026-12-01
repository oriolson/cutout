#!/usr/bin/env python3
import http.server
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
MAX_BYTES = 25 * 1024 * 1024
STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
}
PROCESS_LOCK = threading.Lock()


class Handler(http.server.BaseHTTPRequestHandler):
    def respond(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def error_response(self, status, message):
        self.respond(status, "application/json; charset=utf-8", json.dumps({"error": message}).encode())

    def do_GET(self):
        asset = STATIC_FILES.get(urlsplit(self.path).path)
        if not asset:
            self.error_response(404, "Not found.")
            return
        filename, content_type = asset
        body = (ROOT / filename).read_bytes()
        if filename == "index.html":
            body = body.replace(b'<html lang="en">', b'<html lang="en" data-processor="native">', 1)
        self.respond(200, content_type, body)

    def do_POST(self):
        if self.path != "/api/remove":
            self.error_response(404, "Not found.")
            return
        origin = self.headers.get("Origin")
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            self.error_response(403, "Requests must come from this app.")
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.error_response(400, "Invalid image size.")
            return
        if length <= 0 or length > MAX_BYTES:
            self.error_response(413, "Choose an image smaller than 25 MB.")
            return
        if self.headers.get_content_type() not in ("image/jpeg", "image/png", "image/webp"):
            self.error_response(415, "Choose a PNG, JPEG, or WebP image.")
            return
        self.connection.settimeout(120)
        try:
            image_data = self.rfile.read(length)
            if len(image_data) != length:
                self.error_response(400, "The image upload was incomplete.")
                return
            with tempfile.TemporaryDirectory(prefix="cutout-") as directory:
                input_path = Path(directory) / "input"
                output_path = Path(directory) / "output.png"
                input_path.write_bytes(image_data)
                with PROCESS_LOCK:
                    result = subprocess.run(
                        [str(ROOT / ".build" / "cutout"), str(input_path), str(output_path)],
                        capture_output=True, timeout=180, check=False,
                    )
                if result.returncode != 0:
                    message = result.stderr.decode("utf-8", errors="replace").strip()
                    print(f"Image processing failed: {message}", flush=True)
                    self.error_response(422, message or "Could not remove the background. Try another image.")
                    return
                self.respond(200, "image/png", output_path.read_bytes())
        except (OSError, subprocess.TimeoutExpired) as error:
            print(f"Image processing error: {error}", flush=True)
            self.error_response(500, "Could not process the image. Please try again.")


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8765"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Cutout is running at http://127.0.0.1:{server.server_port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Cutout.")
    finally:
        server.server_close()
