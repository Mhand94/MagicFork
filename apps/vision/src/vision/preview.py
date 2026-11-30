"""Aperçu vidéo annoté diffusé en MJPEG (option --preview-port, désactivée par défaut).

- Écoute UNIQUEMENT sur 127.0.0.1 : le flux ne quitte jamais la machine.
- Rien n'est enregistré : seule la dernière image encodée est gardée en mémoire.
- Fluide : les images de la source sont diffusées (~10 img/s) avec les DERNIÈRES détections
  dessinées par-dessus (l'IA, elle, analyse 2 à 5 images par seconde).

Le tableau de bord l'affiche avec <img src="http://127.0.0.1:<port>/stream">.
"""

from __future__ import annotations

import logging
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import cv2
import numpy as np
import supervision as sv

from vision.camera import FrameSource
from vision.overlay import draw_overlay
from vision.tables import TableMonitor

log = logging.getLogger("vision.preview")

BOUNDARY = "frame"
MAX_WIDTH = 960
JPEG_QUALITY = 75


class PreviewServer:
    def __init__(self, camera: FrameSource, port: int, fps: float = 10.0) -> None:
        self._camera = camera
        self._port = port
        self._interval = 1.0 / fps
        self._state_lock = threading.Lock()
        self._detections = sv.Detections.empty()
        self._monitor: TableMonitor | None = None
        self._analysis_fps = 0.0

        self._jpeg_lock = threading.Condition()
        self._jpeg: bytes | None = None
        self._jpeg_id = 0
        self._stop = threading.Event()

        server = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: object) -> None:
                return

            def do_GET(self) -> None:
                if self.path.split("?")[0] == "/stream":
                    server._serve_stream(self)
                elif self.path.split("?")[0] == "/snapshot.jpg":
                    server._serve_snapshot(self)
                else:
                    self.send_error(HTTPStatus.NOT_FOUND)

        self._http = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        self._http.daemon_threads = True
        self._threads = [
            threading.Thread(target=self._http.serve_forever, name="preview-http", daemon=True),
            threading.Thread(target=self._render_loop, name="preview-render", daemon=True),
        ]

    # ------------------------------------------------------------------ API publique

    def start(self) -> PreviewServer:
        for thread in self._threads:
            thread.start()
        log.info("Aperçu local : http://127.0.0.1:%d/stream (jamais enregistré)", self._port)
        return self

    def stop(self) -> None:
        self._stop.set()
        self._http.shutdown()
        self._http.server_close()
        with self._jpeg_lock:
            self._jpeg_lock.notify_all()

    def update(self, detections: sv.Detections, monitor: TableMonitor, analysis_fps: float) -> None:
        """Appelé par la boucle d'analyse après chaque détection."""
        with self._state_lock:
            self._detections = detections
            self._monitor = monitor
            self._analysis_fps = analysis_fps

    # ------------------------------------------------------------------ rendu

    def _render_loop(self) -> None:
        last_frame_id = -1
        while not self._stop.is_set():
            started = time.monotonic()
            frame_id, frame = self._camera.read()
            if frame is not None and frame_id != last_frame_id:
                last_frame_id = frame_id
                with self._state_lock:
                    detections, monitor, fps = self._detections, self._monitor, self._analysis_fps
                canvas = draw_overlay(frame, detections, monitor, fps) if monitor else frame
                height, width = canvas.shape[:2]
                if width > MAX_WIDTH:
                    canvas = cv2.resize(
                        canvas, (MAX_WIDTH, round(height * MAX_WIDTH / width)), cv2.INTER_AREA
                    )
                ok, buffer = cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY])
                if ok:
                    with self._jpeg_lock:
                        self._jpeg = np.asarray(buffer).tobytes()
                        self._jpeg_id += 1
                        self._jpeg_lock.notify_all()
            self._stop.wait(max(0.0, self._interval - (time.monotonic() - started)))

    def _latest(self, after_id: int, timeout: float = 5.0) -> tuple[int, bytes | None]:
        with self._jpeg_lock:
            self._jpeg_lock.wait_for(lambda: self._jpeg_id != after_id or self._stop.is_set(), timeout)
            return self._jpeg_id, self._jpeg

    # ------------------------------------------------------------------ HTTP

    def _serve_snapshot(self, handler: BaseHTTPRequestHandler) -> None:
        _, jpeg = self._latest(after_id=-1, timeout=0)
        if jpeg is None:
            handler.send_error(HTTPStatus.SERVICE_UNAVAILABLE)
            return
        handler.send_response(HTTPStatus.OK)
        handler.send_header("Content-Type", "image/jpeg")
        handler.send_header("Content-Length", str(len(jpeg)))
        handler.send_header("Cache-Control", "no-store")
        handler.end_headers()
        handler.wfile.write(jpeg)

    def _serve_stream(self, handler: BaseHTTPRequestHandler) -> None:
        handler.send_response(HTTPStatus.OK)
        handler.send_header("Content-Type", f"multipart/x-mixed-replace; boundary={BOUNDARY}")
        handler.send_header("Cache-Control", "no-store")
        handler.end_headers()
        last_id = -1
        try:
            while not self._stop.is_set():
                last_id, jpeg = self._latest(last_id)
                if jpeg is None:
                    continue
                header = f"--{BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: {len(jpeg)}\r\n\r\n"
                handler.wfile.write(header.encode())
                handler.wfile.write(jpeg)
                handler.wfile.write(b"\r\n")
        except BrokenPipeError, ConnectionResetError, ConnectionAbortedError:
            return  # le navigateur a fermé l'onglet
