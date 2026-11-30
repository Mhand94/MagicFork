"""Simulateur de service pour les démonstrations (aucune caméra, aucun modèle d'IA).

Usage : uv run python -m vision.demo [--speed 2] [--occupancy 0.6]
        ou, depuis la racine du monorepo : pnpm demo:salle

Envoie de VRAIS événements au tableau de bord par la même API que le service vision
(clé VISION_CAMERA_KEY du fichier .env) : caméra en ligne, tables occupées depuis un moment,
arrivées, départs et changements du nombre de couverts. Ctrl+C pour arrêter.
"""

from __future__ import annotations

import argparse
import logging
import random
import sys
import time
from datetime import UTC, datetime, timedelta

from pydantic import ValidationError

from vision.config import Settings
from vision.heartbeat import Heartbeat, InvalidCameraKeyError
from vision.publisher import Publisher, describe
from vision.tables import TableEvent

log = logging.getLogger("vision.demo")


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m vision.demo", description=__doc__.splitlines()[0])
    parser.add_argument(
        "--speed", type=float, default=1.0, help="accélère la simulation (2 = deux fois plus vite)"
    )
    parser.add_argument(
        "--occupancy", type=float, default=0.6, help="taux d'occupation visé (0-1, défaut 0.6)"
    )
    parser.add_argument("--api-url", dest="api_url", default=None, help="URL du tableau de bord")
    parser.add_argument("--seed", type=int, default=None, help="graine aléatoire (démo reproductible)")
    return parser.parse_args(argv)


class DemoRoom:
    def __init__(self, labels: list[str], occupancy: float, rng: random.Random) -> None:
        self.labels = labels
        self.occupancy = occupancy
        self.rng = rng
        # label -> (personnes, installée depuis)
        self.occupied: dict[str, tuple[int, datetime]] = {}

    def _event(self, label: str, kind: str, people: int, since: datetime | None) -> TableEvent:
        return TableEvent(
            table=label, type=kind, people=people, occurred_at=datetime.now(UTC), occupied_since=since
        )  # type: ignore[arg-type]

    def _group_size(self) -> int:
        return self.rng.choices([1, 2, 3, 4, 5, 6], weights=[10, 40, 15, 25, 5, 5])[0]

    def opening(self) -> list[TableEvent]:
        """État de départ : tables libérées puis une partie déjà occupée depuis 5 à 50 minutes."""
        events = [self._event(label, "table_freed", 0, None) for label in self.labels]
        target = max(1, round(len(self.labels) * self.occupancy))
        for label in self.rng.sample(self.labels, target):
            people = self._group_size()
            since = datetime.now(UTC) - timedelta(minutes=self.rng.randint(5, 50))
            self.occupied[label] = (people, since)
            events.append(self._event(label, "table_occupied", people, since))
        return events

    def step(self) -> list[TableEvent]:
        """Une évolution plausible de la salle : arrivée, départ ou changement de couverts."""
        free = [label for label in self.labels if label not in self.occupied]
        ratio = len(self.occupied) / len(self.labels)
        roll = self.rng.random()

        if free and (ratio < self.occupancy or roll < 0.35):
            label = self.rng.choice(free)
            people = self._group_size()
            since = datetime.now(UTC) - timedelta(seconds=10)  # présence confirmée après 10 s
            self.occupied[label] = (people, since)
            return [self._event(label, "table_occupied", people, since)]

        if self.occupied and roll < 0.75:
            label = self.rng.choice(list(self.occupied))
            del self.occupied[label]
            return [self._event(label, "table_freed", 0, None)]

        if self.occupied:
            label = self.rng.choice(list(self.occupied))
            people, since = self.occupied[label]
            new_people = max(1, people + self.rng.choice([-1, 1, 2]))
            if new_people != people:
                self.occupied[label] = (new_people, since)
                return [self._event(label, "people_changed", new_people, since)]
        return []


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(message)s", datefmt="%H:%M:%S")
    for noisy in ("httpx", "httpcore"):
        logging.getLogger(noisy).setLevel(logging.WARNING)

    try:
        overrides = {"api_url": args.api_url} if args.api_url else {}
        settings = Settings(**overrides)
    except ValidationError as error:
        print(f"❌ Configuration invalide : {error.errors()[0]['msg']}", file=sys.stderr)
        return 2
    assert settings.camera_key is not None
    key = settings.camera_key.get_secret_value()

    heartbeat = Heartbeat(api_url=settings.api_url, camera_key=key, camera_id=None, interval=20)
    try:
        info = heartbeat.beat()
    except InvalidCameraKeyError as error:
        log.error("Clé de caméra refusée : %s (régénérez-la avec pnpm db:seed --rotate-key)", error)
        return 2
    if info is None:
        log.error("Tableau de bord injoignable sur %s : lancez d'abord « pnpm dev »", settings.api_url)
        return 2
    if not info.tables:
        log.error("Aucune table pour %s : lancez « pnpm db:seed »", info.restaurant)
        return 2

    log.info("Démo : %s · %d tables · Ctrl+C pour arrêter", info.restaurant, len(info.tables))
    heartbeat.start()
    publisher = Publisher(
        api_url=settings.api_url, camera_key=key, camera_id=None, queue_max=1000, dry_run=False
    ).start()

    room = DemoRoom(info.tables, min(max(args.occupancy, 0.1), 1.0), random.Random(args.seed))
    publisher.publish(room.opening())
    log.info("Salle initialisée : %d table(s) occupée(s)", len(room.occupied))

    try:
        while True:
            time.sleep(room.rng.uniform(12, 30) / max(args.speed, 0.1))
            events = room.step()
            for event in events:
                log.info("➜ %s", describe(event))
            publisher.publish(events)
    except KeyboardInterrupt:
        log.info("Fin de la démo")
    finally:
        heartbeat.stop()
        publisher.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
