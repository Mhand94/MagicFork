"""Lecture du flux vidéo en temps réel.

Un thread lit le flux en continu et ne conserve que la DERNIÈRE image : l'analyse ne prend jamais de retard,
même si elle est plus lente que la caméra. Reconnexion automatique avec attente progressive (1, 2, 5, 10 s).
Aucune image n'est jamais écrite sur disque.
"""

from __future__ import annotations

import logging
import threading
import time
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import cv2
import numpy as np

log = logging.getLogger("vision.camera")

BACKOFF_SECONDS = (1, 2, 5, 10)


def describe_source(source: int | str) -> str:
    """Description lisible de la source, sans identifiants éventuels (rtsp://user:mdp@…)."""
    if isinstance(source, int):
        return f"webcam {source}"
    parts = urlsplit(source)
    if parts.scheme and parts.netloc:
        host = parts.hostname or ""
        if parts.port:
            host = f"{host}:{parts.port}"
        return urlunsplit((parts.scheme, host, parts.path, "", ""))
    return f"fichier {Path(source).name}"


class FrameSource:
    def __init__(self, source: int | str) -> None:
        self._source = source
        self._is_file = isinstance(source, str) and Path(source).is_file()
        self._is_url = isinstance(source, str) and "://" in source
        self.description = describe_source(source)

        self._lock = threading.Lock()
        self._frame: np.ndarray | None = None
        self._frame_id = 0
        self._first_frame = threading.Event()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="camera", daemon=True)

    # ------------------------------------------------------------------ API publique

    def start(self) -> FrameSource:
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=5)

    def wait_for_first_frame(self, timeout: float) -> bool:
        return self._first_frame.wait(timeout)

    def read(self) -> tuple[int, np.ndarray | None]:
        """Renvoie (numéro, image) de la dernière image reçue ; le numéro permet d'ignorer les doublons."""
        with self._lock:
            return self._frame_id, self._frame

    # ------------------------------------------------------------------ boucle de lecture

    def _open(self) -> cv2.VideoCapture | None:
        capture = (
            cv2.VideoCapture(self._source, cv2.CAP_FFMPEG) if self._is_url else cv2.VideoCapture(self._source)
        )
        if not capture.isOpened():
            capture.release()
            return None
        # Tampon minimal : on veut l'image la plus récente, pas une file d'images en retard.
        capture.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return capture

    def _run(self) -> None:
        attempt = 0
        while not self._stop.is_set():
            capture = self._open()
            if capture is None:
                delay = BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS) - 1)]
                log.warning("Impossible d'ouvrir %s : nouvelle tentative dans %d s", self.description, delay)
                attempt += 1
                self._stop.wait(delay)
                continue

            width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
            source_fps = capture.get(cv2.CAP_PROP_FPS) or 0.0
            log.info("Flux ouvert : %s (%dx%d, %.0f img/s)", self.description, width, height, source_fps)

            if self._read_loop(capture, source_fps):
                attempt = 0  # le flux a fonctionné : on repart du délai le plus court
            capture.release()

            if not self._stop.is_set():
                delay = BACKOFF_SECONDS[min(attempt, len(BACKOFF_SECONDS) - 1)]
                log.warning("Flux interrompu (%s) : reconnexion dans %d s", self.description, delay)
                attempt += 1
                self._stop.wait(delay)

    def _read_loop(self, capture: cv2.VideoCapture, source_fps: float) -> bool:
        """Lit les images jusqu'à une coupure. Renvoie True si au moins une image a été lue."""
        received = False
        # Fichier vidéo : lecture au rythme réel pour simuler un flux en direct.
        frame_interval = 1.0 / source_fps if self._is_file and source_fps > 0 else 0.0
        next_frame_at = time.monotonic()

        while not self._stop.is_set():
            ok, frame = capture.read()
            if not ok:
                if self._is_file and received:
                    log.info("Fin de la vidéo : reprise au début (lecture en boucle)")
                    if capture.set(cv2.CAP_PROP_POS_FRAMES, 0):
                        next_frame_at = time.monotonic()
                        continue
                return received

            with self._lock:
                self._frame = frame
                self._frame_id += 1
            received = True
            self._first_frame.set()

            if frame_interval:
                next_frame_at += frame_interval
                self._stop.wait(max(0.0, next_frame_at - time.monotonic()))
        return received
