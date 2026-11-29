"""Outil de dessin des zones de tables à la souris.

Usage : uv run python -m vision.draw_zones --source <flux> --out config/zones.json

  Clic gauche     ajoute un coin de la table en cours
  Entrée          valide la table (son nom est demandé dans le terminal, ex. T1)
  Retour arrière  annule le dernier point (ou la dernière table si aucun point en cours)
  S               sauvegarde le fichier JSON
  Échap           quitte

L'image capturée sert uniquement au dessin : elle n'est jamais enregistrée.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from uuid import UUID

import cv2
import numpy as np

from vision.camera import FrameSource

WINDOW = "Zones des tables - Entree: valider  Retour: annuler  S: sauvegarder  Echap: quitter"
KEY_ENTER = {10, 13}
KEY_BACKSPACE = {8, 127}
KEY_ESCAPE = 27


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m vision.draw_zones", description=__doc__.splitlines()[0])
    parser.add_argument("--source", default="0", help="webcam (0), fichier vidéo, URL rtsp:// ou http://")
    parser.add_argument("--out", type=Path, default=Path("config/zones.json"), help="fichier JSON à produire")
    parser.add_argument(
        "--restaurant-id", type=UUID, default=None, help="identifiant du restaurant (facultatif)"
    )
    parser.add_argument("--camera-id", type=UUID, default=None, help="identifiant de la caméra (facultatif)")
    return parser.parse_args(argv)


def capture_frame(source: int | str, timeout: float = 20.0) -> np.ndarray:
    camera = FrameSource(source).start()
    try:
        if not camera.wait_for_first_frame(timeout):
            raise SystemExit(f"Aucune image reçue de {camera.description} en {timeout:.0f} s.")
        _, frame = camera.read()
        assert frame is not None
        return frame.copy()
    finally:
        camera.stop()


def render(frame: np.ndarray, tables: list[dict], current: list[tuple[int, int]]) -> np.ndarray:
    canvas = frame.copy()
    for table in tables:
        points = np.array(table["polygon"], dtype=np.int32)
        cv2.polylines(canvas, [points], True, (114, 202, 45), 2)
        x, y = table["polygon"][0]
        cv2.putText(canvas, table["label"], (x + 4, y + 22), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (114, 202, 45), 2)
    for point in current:
        cv2.circle(canvas, point, 5, (235, 71, 112), -1)
    if len(current) > 1:
        cv2.polylines(canvas, [np.array(current, dtype=np.int32)], False, (235, 71, 112), 2)
    return canvas


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    source: int | str = int(args.source) if args.source.isdigit() else args.source
    frame = capture_frame(source)
    height, width = frame.shape[:2]
    print(f"Image capturée ({width}x{height}). Cliquez les coins de chaque table dans la fenêtre.")

    tables: list[dict] = []
    current: list[tuple[int, int]] = []

    def on_mouse(event: int, x: int, y: int, _flags: int, _param: object) -> None:
        if event == cv2.EVENT_LBUTTONDOWN:
            current.append((x, y))

    cv2.namedWindow(WINDOW, cv2.WINDOW_NORMAL)
    cv2.setMouseCallback(WINDOW, on_mouse)

    while True:
        cv2.imshow(WINDOW, render(frame, tables, current))
        key = cv2.waitKey(30) & 0xFF

        if key in KEY_ENTER:
            if len(current) < 3:
                print("Une table doit avoir au moins 3 coins.")
                continue
            default = f"T{len(tables) + 1}"
            label = input(f"Nom de la table [{default}] : ").strip() or default
            if any(table["label"] == label for table in tables):
                print(f"Le nom « {label} » existe déjà.")
                continue
            tables.append({"label": label, "polygon": [list(point) for point in current]})
            current.clear()
            print(f"Table {label} ajoutée ({len(tables)} au total).")
        elif key in KEY_BACKSPACE:
            if current:
                current.pop()
            elif tables:
                removed = tables.pop()
                print(f"Table {removed['label']} supprimée.")
        elif key in {ord("s"), ord("S")}:
            if not tables:
                print("Aucune table à sauvegarder.")
                continue
            data = {
                "restaurant_id": str(args.restaurant_id) if args.restaurant_id else None,
                "camera_id": str(args.camera_id) if args.camera_id else None,
                "resolution": [width, height],
                "tables": tables,
            }
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            print(f"✅ {len(tables)} table(s) sauvegardée(s) dans {args.out}")
        elif key == KEY_ESCAPE:
            break

    cv2.destroyAllWindows()
    return 0


if __name__ == "__main__":
    sys.exit(main())
