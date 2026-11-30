"""Aperçu vidéo annoté (--show ou --preview-port, désactivés par défaut). Rien n'est enregistré."""

from __future__ import annotations

import cv2
import numpy as np
import supervision as sv

from vision.tables import TableMonitor, TableState

GREEN = (114, 202, 45)  # BGR, vert Wedges #2DCA72
RED = (107, 61, 245)  # BGR, rouge Wedges #F53D6B
PURPLE = (235, 71, 112)  # BGR, violet Wedges #7047EB
WHITE = (255, 255, 255)
FONT = cv2.FONT_HERSHEY_SIMPLEX


def _label(
    canvas: np.ndarray, text: str, origin: tuple[int, int], color: tuple[int, int, int], scale: float
) -> None:
    """Texte sur fond coloré, lisible quelle que soit l'image."""
    thickness = max(1, round(scale * 2))
    (width, height), baseline = cv2.getTextSize(text, FONT, scale, thickness)
    x, y = origin
    pad = round(6 * scale)
    cv2.rectangle(canvas, (x, y), (x + width + 2 * pad, y + height + baseline + 2 * pad), color, -1)
    cv2.putText(canvas, text, (x + pad, y + height + pad), FONT, scale, WHITE, thickness, cv2.LINE_AA)


def draw_overlay(
    frame: np.ndarray, detections: sv.Detections, monitor: TableMonitor, fps: float
) -> np.ndarray:
    canvas = frame.copy()
    # Échelle relative à une image 1280 px de large : textes et traits lisibles en 720p comme en 4K.
    scale = canvas.shape[1] / 1280
    line = max(2, round(3 * scale))

    for x1, y1, x2, y2 in detections.xyxy.astype(int):
        cv2.rectangle(canvas, (x1, y1), (x2, y2), PURPLE, line)
        center = ((x1 + x2) // 2, (y1 + y2) // 2)
        cv2.circle(canvas, center, max(4, round(6 * scale)), PURPLE, -1)

    for label, polygon in monitor.polygons.items():
        tracker = monitor.trackers[label]
        occupied = tracker.state is TableState.OCCUPIED
        color = RED if occupied else GREEN
        cv2.polylines(canvas, [polygon.reshape(-1, 1, 2).astype(np.int32)], True, color, line + 1)
        # Polices OpenCV limitées à l'ASCII : pas d'accents dans l'aperçu.
        text = f"{label}  OCCUPEE  {tracker.people} pers." if occupied else f"{label}  LIBRE"
        x, y = polygon.min(axis=0)
        _label(canvas, text, (int(x) + line, int(y) + line), color, 0.8 * scale)

    _label(
        canvas,
        f"IA : {fps:.1f} analyses/s",
        (round(10 * scale), round(10 * scale)),
        (40, 40, 40),
        0.7 * scale,
    )
    return canvas
