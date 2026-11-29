"""Aperçu vidéo annoté (option --show, désactivée par défaut). Rien n'est enregistré."""

from __future__ import annotations

import cv2
import numpy as np
import supervision as sv

from vision.tables import TableMonitor, TableState

GREEN = (114, 202, 45)  # BGR, vert Wedges #2DCA72
RED = (107, 61, 245)  # BGR, rouge Wedges #F53D6B
PURPLE = (235, 71, 112)  # BGR, violet Wedges #7047EB


def draw_overlay(
    frame: np.ndarray, detections: sv.Detections, monitor: TableMonitor, fps: float
) -> np.ndarray:
    canvas = frame.copy()

    for label, polygon in monitor.polygons.items():
        tracker = monitor.trackers[label]
        occupied = tracker.state is TableState.OCCUPIED
        color = RED if occupied else GREEN
        cv2.polylines(canvas, [polygon.reshape(-1, 1, 2).astype(np.int32)], True, color, 2)
        # Polices OpenCV limitées à l'ASCII : pas d'accents dans l'aperçu.
        text = f"{label} OCCUPEE {tracker.people}p" if occupied else f"{label} LIBRE"
        x, y = polygon[0]
        cv2.putText(
            canvas, text, (int(x) + 4, int(y) + 20), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2, cv2.LINE_AA
        )

    for x1, y1, x2, y2 in detections.xyxy.astype(int):
        cv2.rectangle(canvas, (x1, y1), (x2, y2), PURPLE, 2)
        center = ((x1 + x2) // 2, (y1 + y2) // 2)
        cv2.circle(canvas, center, 4, PURPLE, -1)

    cv2.putText(canvas, f"{fps:.1f} analyses/s", (10, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
    return canvas
