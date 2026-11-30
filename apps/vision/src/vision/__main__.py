"""Point d'entrée du service : uv run python -m vision [options]

Pipeline, image par image :
caméra (dernière image) → RF-DETR (personnes) → ByteTrack (suivi) → zones des tables
→ machine à états → événement → tableau de bord (file d'attente hors ligne).
"""

from __future__ import annotations

import logging
import os
import sys
import time
from collections.abc import Sequence
from urllib.parse import urlsplit

from pydantic import ValidationError

from vision.camera import FrameSource, describe_source
from vision.config import Settings, load_settings
from vision.publisher import Publisher, describe
from vision.tables import TableMonitor, load_zones, zones_layout

log = logging.getLogger("vision")

STATS_EVERY_SECONDS = 30.0
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def setup_logging(level: str) -> None:
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-7s | %(name)-17s | %(message)s",
        datefmt="%H:%M:%S",
    )
    # Bibliothèques tierces : seulement les avertissements.
    for noisy in ("httpx", "httpcore", "rfdetr", "huggingface_hub", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    # transformers n'est utilisé que pour le squelette DINOv2 : ses messages de configuration sont du bruit.
    logging.getLogger("transformers").setLevel(logging.ERROR)


def print_settings_error(error: ValidationError) -> None:
    print("❌ Paramètres invalides :", file=sys.stderr)
    for issue in error.errors():
        field = ".".join(str(part) for part in issue["loc"]) or "configuration"
        print(f"   - {field} : {issue['msg']}", file=sys.stderr)


class FpsCounter:
    def __init__(self) -> None:
        self._started = time.monotonic()
        self._frames = 0
        self._inference = 0.0

    def tick(self, inference_seconds: float) -> None:
        self._frames += 1
        self._inference += inference_seconds

    def report_if_due(self, pending: int) -> None:
        elapsed = time.monotonic() - self._started
        if elapsed < STATS_EVERY_SECONDS:
            return
        fps = self._frames / elapsed
        avg_ms = (self._inference / self._frames * 1000) if self._frames else 0.0
        log.info(
            "FPS moyen : %.1f analyses/s (inférence %.0f ms) · %d événement(s) en attente",
            fps,
            avg_ms,
            pending,
        )
        self._started, self._frames, self._inference = time.monotonic(), 0, 0.0


def run(settings: Settings) -> int:
    # Aucune télémétrie des bibliothèques Hugging Face (le modèle s'exécute entièrement en local).
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

    zones = load_zones(settings.zones)
    log.info("Zones chargées : %d table(s) (%s)", len(zones.tables), ", ".join(t.label for t in zones.tables))

    camera_key = settings.camera_key.get_secret_value() if settings.camera_key else None
    camera_id = str(zones.camera_id) if zones.camera_id else None

    heartbeat = None
    if settings.dry_run:
        log.info("Mode --dry-run : aucun envoi, les événements sont seulement affichés")
    else:
        from vision.heartbeat import Heartbeat, InvalidCameraKeyError

        if (
            urlsplit(settings.api_url).scheme == "http"
            and urlsplit(settings.api_url).hostname not in LOCAL_HOSTS
        ):
            log.warning("VISION_API_URL n'utilise pas https : la clé de la caméra circule en clair")
        assert camera_key is not None
        heartbeat = Heartbeat(
            api_url=settings.api_url,
            camera_key=camera_key,
            camera_id=camera_id,
            interval=settings.heartbeat_interval,
            layout=zones_layout(zones),
        )
        try:
            info = heartbeat.beat()
        except InvalidCameraKeyError as error:
            log.error("Clé de caméra refusée par le tableau de bord : %s", error)
            return 2
        if info is None:
            log.warning("Tableau de bord injoignable (%s) : démarrage hors ligne", settings.api_url)
        else:
            log.info("Connecté : %s · %s", info.restaurant, info.camera)
            unknown = sorted({t.label for t in zones.tables} - set(info.tables))
            if unknown:
                log.warning(
                    "Tables absentes du tableau de bord (ignorées par le serveur) : %s", ", ".join(unknown)
                )
        heartbeat.start()

    # Imports lourds (PyTorch) après la validation de la configuration.
    from trackers import ByteTrackTracker

    from vision.detector import PersonDetector, select_device

    device = select_device(settings.device)
    log.info("Périphérique de calcul : %s", device.upper())

    camera = FrameSource(settings.source_value).start()
    detector = PersonDetector(settings.model, settings.conf, device)
    tracker = ByteTrackTracker(
        frame_rate=settings.fps,
        track_activation_threshold=settings.conf,
        minimum_consecutive_frames=2,
    )
    publisher = Publisher(
        api_url=settings.api_url,
        camera_key=camera_key,
        camera_id=camera_id,
        queue_max=settings.queue_max,
        dry_run=settings.dry_run,
    ).start()

    preview = None
    if settings.preview_port:
        from vision.preview import PreviewServer

        preview = PreviewServer(camera, settings.preview_port).start()

    if not camera.wait_for_first_frame(timeout=30):
        log.warning("Toujours aucune image de %s : attente du flux…", camera.description)

    period = 1.0 / settings.fps
    monitor: TableMonitor | None = None
    last_frame_id = -1
    stats = FpsCounter()
    analysis_fps = 0.0
    log.info("Analyse démarrée : %.0f analyses/s (Ctrl+C pour arrêter)", settings.fps)

    try:
        while True:
            loop_started = time.monotonic()
            frame_id, frame = camera.read()
            if frame is None or frame_id == last_frame_id:
                time.sleep(0.01)
                continue
            last_frame_id = frame_id

            height, width = frame.shape[:2]
            if monitor is None or monitor.frame_size != (width, height):
                if (width, height) != tuple(zones.resolution):
                    log.info(
                        "Résolution du flux %dx%d ≠ zones %dx%d : polygones redimensionnés",
                        width,
                        height,
                        *zones.resolution,
                    )
                monitor = TableMonitor(
                    zones,
                    (width, height),
                    occupy_after=settings.occupy_after,
                    free_after=settings.free_after,
                    people_window=settings.people_window,
                    presence_gap=settings.presence_gap,
                )

            inference_started = time.monotonic()
            detections = tracker.update(detector.detect(frame))
            stats.tick(time.monotonic() - inference_started)

            events = monitor.process(detections, time.monotonic())
            for event in events:
                log.info("➜ %s", describe(event))
            publisher.publish(events)
            stats.report_if_due(publisher.pending)

            elapsed = time.monotonic() - loop_started
            instant_fps = 1.0 / max(elapsed, period)
            # Moyenne glissante (la première mesure sert de point de départ).
            analysis_fps = instant_fps if analysis_fps == 0 else 0.8 * analysis_fps + 0.2 * instant_fps
            if preview:
                preview.update(detections, monitor, analysis_fps)

            if settings.show:
                import cv2

                from vision.overlay import draw_overlay

                cv2.imshow(
                    "Vision des tables (Echap pour quitter)",
                    draw_overlay(frame, detections, monitor, analysis_fps),
                )
                if cv2.waitKey(1) & 0xFF in {27, ord("q")}:
                    break

            time.sleep(max(0.0, period - (time.monotonic() - loop_started)))
    except KeyboardInterrupt:
        log.info("Arrêt demandé")
    finally:
        if preview:
            preview.stop()
        camera.stop()
        if heartbeat:
            heartbeat.stop()
        publisher.stop()
        if settings.show:
            import cv2

            cv2.destroyAllWindows()
        log.info("Service arrêté")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    try:
        settings = load_settings(argv)
    except ValidationError as error:
        print_settings_error(error)
        return 2
    except FileNotFoundError as error:
        print(f"❌ Fichier de configuration introuvable : {error}", file=sys.stderr)
        return 2
    setup_logging(settings.log_level)
    log.info(
        "Vision des tables : démarrage (modèle %s, source %s)",
        settings.model,
        describe_source(settings.source_value),
    )
    try:
        return run(settings)
    except FileNotFoundError as error:
        log.error("Fichier introuvable : %s", error.filename)
        return 2


if __name__ == "__main__":
    sys.exit(main())
