"""Zones des tables et machine à états (cœur du module, sans dépendance au modèle d'IA).

      présence continue ≥ occupy_after
LIBRE ────────────────────────────────▶ OCCUPÉE
  ▲                                        │
  └──── absence continue ≥ free_after ─────┘
"""

from __future__ import annotations

import json
import statistics
import time
from collections import deque
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from pathlib import Path
from typing import Literal
from uuid import UUID

import numpy as np
import supervision as sv
from pydantic import BaseModel, Field, field_validator, model_validator

EventType = Literal["table_occupied", "table_freed", "people_changed"]


# --------------------------------------------------------------------------- zones.json


class TableZone(BaseModel):
    label: str = Field(min_length=1, max_length=50)
    polygon: list[tuple[int, int]] = Field(min_length=3)


class ZonesConfig(BaseModel):
    restaurant_id: UUID | None = None
    camera_id: UUID | None = None
    resolution: tuple[int, int]
    tables: list[TableZone] = Field(min_length=1)

    @field_validator("resolution")
    @classmethod
    def _positive_resolution(cls, value: tuple[int, int]) -> tuple[int, int]:
        if value[0] <= 0 or value[1] <= 0:
            raise ValueError("la résolution doit être strictement positive")
        return value

    @model_validator(mode="after")
    def _unique_labels(self) -> ZonesConfig:
        labels = [table.label for table in self.tables]
        duplicates = sorted({label for label in labels if labels.count(label) > 1})
        if duplicates:
            raise ValueError(f"noms de tables en double : {', '.join(duplicates)}")
        return self


def zones_layout(zones: ZonesConfig) -> dict[str, object]:
    """Zones des tables telles qu'envoyées au tableau de bord (coordonnées dans l'image, sans image)."""
    return {
        "resolution": list(zones.resolution),
        "tables": [
            {"label": table.label, "polygon": [list(point) for point in table.polygon]}
            for table in zones.tables
        ],
    }


def load_zones(path: Path) -> ZonesConfig:
    return ZonesConfig.model_validate(json.loads(Path(path).read_text(encoding="utf-8")))


def scale_polygon(
    polygon: list[tuple[int, int]],
    from_resolution: tuple[int, int],
    to_resolution: tuple[int, int],
) -> list[tuple[int, int]]:
    """Redimensionne un polygone dessiné à une résolution vers celle du flux réel."""
    scale_x = to_resolution[0] / from_resolution[0]
    scale_y = to_resolution[1] / from_resolution[1]
    return [(round(x * scale_x), round(y * scale_y)) for x, y in polygon]


# --------------------------------------------------------------------------- machine à états


class TableState(StrEnum):
    FREE = "free"
    OCCUPIED = "occupied"


@dataclass(frozen=True, slots=True)
class StateChange:
    """Changement produit par la machine à états (temps monotones, en secondes)."""

    type: EventType
    people: int
    at: float
    occupied_since: float | None


class TableTracker:
    """Machine à états d'une table.

    - Un passage bref (serveur) ne déclenche rien : il faut `occupy_after` secondes de présence continue.
      Une micro-coupure de détection (< `presence_gap`) n'interrompt pas cette présence.
    - Une absence courte ne libère pas la table : il faut `free_after` secondes d'absence continue.
    - Le nombre de personnes est la médiane des comptages sur les `people_window` dernières secondes.
    """

    def __init__(
        self,
        label: str,
        *,
        occupy_after: float,
        free_after: float,
        people_window: float,
        presence_gap: float = 1.0,
    ) -> None:
        self.label = label
        self.occupy_after = occupy_after
        self.free_after = free_after
        self.people_window = people_window
        self.presence_gap = presence_gap

        self.state = TableState.FREE
        self.people = 0
        self.occupied_since: float | None = None
        self._presence_since: float | None = None
        self._last_seen: float | None = None
        self._absence_since: float | None = None
        self._samples: deque[tuple[float, int]] = deque()
        self._pending_people: int | None = None
        self._pending_since: float | None = None

    def _stable_people(self, now: float) -> int:
        while self._samples and now - self._samples[0][0] > self.people_window:
            self._samples.popleft()
        if not self._samples:
            return 0
        return int(statistics.median_low(count for _, count in self._samples))

    def _reset(self) -> None:
        self.state = TableState.FREE
        self.people = 0
        self.occupied_since = None
        self._presence_since = None
        self._last_seen = None
        self._absence_since = None
        self._samples.clear()
        self._pending_people = None
        self._pending_since = None

    def update(self, count: int, now: float) -> list[StateChange]:
        """Intègre le nombre de personnes vues dans la zone à l'instant `now` (secondes monotones)."""
        changes: list[StateChange] = []
        present = count > 0
        if present:
            self._samples.append((now, count))
            self._last_seen = now

        if self.state is TableState.FREE:
            if present:
                if self._presence_since is None:
                    self._presence_since = now
                if now - self._presence_since >= self.occupy_after:
                    self.state = TableState.OCCUPIED
                    self.occupied_since = self._presence_since
                    self._absence_since = None
                    self.people = max(1, self._stable_people(now))
                    changes.append(StateChange("table_occupied", self.people, now, self.occupied_since))
            elif self._last_seen is None or now - self._last_seen >= self.presence_gap:
                # Personne depuis plus que la tolérance : le compteur de présence repart de zéro.
                self._presence_since = None
                self._last_seen = None
                self._samples.clear()
            return changes

        # État OCCUPÉE
        if present:
            self._absence_since = None
            stable = self._stable_people(now)
            if stable <= 0 or stable == self.people:
                self._pending_people = None
                self._pending_since = None
            elif stable != self._pending_people or self._pending_since is None:
                # Nouveau comptage : il doit tenir `people_window` secondes avant d'être annoncé
                # (évite les « 1 ↔ 2 personnes » dus aux occultations partielles).
                self._pending_people = stable
                self._pending_since = now
            elif now - self._pending_since >= self.people_window:
                self.people = stable
                self._pending_people = None
                self._pending_since = None
                changes.append(StateChange("people_changed", stable, now, self.occupied_since))
            return changes

        if self._absence_since is None:
            self._absence_since = now
        if now - self._absence_since >= self.free_after:
            self._reset()
            changes.append(StateChange("table_freed", 0, now, None))
        return changes


# --------------------------------------------------------------------------- surveillance de la salle


@dataclass(frozen=True, slots=True)
class TableEvent:
    """Événement publié vers le tableau de bord (horodatages UTC)."""

    table: str
    type: EventType
    people: int
    occurred_at: datetime
    occupied_since: datetime | None

    def to_payload(self) -> dict[str, object]:
        return {
            "table": self.table,
            "type": self.type,
            "people": self.people,
            "occurred_at": self.occurred_at.isoformat(),
            "occupied_since": self.occupied_since.isoformat() if self.occupied_since else None,
        }


class TableMonitor:
    """Associe chaque table à une zone polygonale et à sa machine à états."""

    def __init__(
        self,
        zones: ZonesConfig,
        frame_size: tuple[int, int],
        *,
        occupy_after: float,
        free_after: float,
        people_window: float,
        presence_gap: float = 1.0,
        epoch_offset: float | None = None,
    ) -> None:
        self.frame_size = frame_size
        # Conversion temps monotone → heure réelle (les durées ne dépendent pas des réglages d'horloge).
        self._epoch_offset = time.time() - time.monotonic() if epoch_offset is None else epoch_offset
        self.polygons: dict[str, np.ndarray] = {}
        self._zones: dict[str, sv.PolygonZone] = {}
        self.trackers: dict[str, TableTracker] = {}

        for table in zones.tables:
            polygon = np.array(scale_polygon(table.polygon, zones.resolution, frame_size), dtype=np.int64)
            self.polygons[table.label] = polygon
            # Ancre CENTER : une personne compte pour la table où se trouve le centre de sa boîte.
            self._zones[table.label] = sv.PolygonZone(
                polygon=polygon, triggering_anchors=(sv.Position.CENTER,)
            )
            self.trackers[table.label] = TableTracker(
                table.label,
                occupy_after=occupy_after,
                free_after=free_after,
                people_window=people_window,
                presence_gap=presence_gap,
            )

    def _to_datetime(self, monotonic_time: float) -> datetime:
        return datetime.fromtimestamp(self._epoch_offset + monotonic_time, tz=UTC)

    def count_people(self, detections: sv.Detections) -> dict[str, int]:
        if len(detections) == 0:
            return dict.fromkeys(self._zones, 0)
        return {label: int(zone.trigger(detections).sum()) for label, zone in self._zones.items()}

    def process(self, detections: sv.Detections, now: float) -> list[TableEvent]:
        events: list[TableEvent] = []
        for label, count in self.count_people(detections).items():
            for change in self.trackers[label].update(count, now):
                events.append(
                    TableEvent(
                        table=label,
                        type=change.type,
                        people=change.people,
                        occurred_at=self._to_datetime(change.at),
                        occupied_since=(
                            self._to_datetime(change.occupied_since)
                            if change.occupied_since is not None
                            else None
                        ),
                    )
                )
        return events
