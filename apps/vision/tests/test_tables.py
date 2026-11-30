"""Tests de la machine à états et des zones (sans modèle d'IA)."""

from __future__ import annotations

from datetime import UTC, datetime

import numpy as np
import pytest
import supervision as sv
from pydantic import ValidationError

from vision.tables import TableMonitor, TableState, TableTracker, ZonesConfig, scale_polygon, zones_layout

OCCUPY_AFTER = 10.0
FREE_AFTER = 30.0


def make_tracker(**overrides: float) -> TableTracker:
    params = {
        "occupy_after": OCCUPY_AFTER,
        "free_after": FREE_AFTER,
        "people_window": 5.0,
        "presence_gap": 1.0,
    }
    params.update(overrides)
    return TableTracker("T1", **params)


def feed(tracker: TableTracker, count: int, start: float, end: float, step: float = 0.2) -> list:
    """Simule des analyses à 5 images/s entre `start` (inclus) et `end` (exclu)."""
    changes = []
    steps = round((end - start) / step)
    for index in range(steps):
        changes.extend(tracker.update(count, start + index * step))
    return changes


def test_libre_vers_occupee_apres_le_delai() -> None:
    tracker = make_tracker()
    assert feed(tracker, 2, 0.0, 9.8) == []
    assert tracker.state is TableState.FREE

    changes = feed(tracker, 2, 9.8, 10.2)
    assert [c.type for c in changes] == ["table_occupied"]
    assert changes[0].people == 2
    assert changes[0].occupied_since == 0.0  # heure d'installation = début de la présence
    assert tracker.state is TableState.OCCUPIED


def test_le_temps_zero_est_gere_explicitement() -> None:
    """Régression : avec `x or now`, une présence commencée à t=0 était perdue."""
    tracker = make_tracker(occupy_after=0.0)
    changes = tracker.update(1, 0.0)
    assert [c.type for c in changes] == ["table_occupied"]
    assert changes[0].occupied_since == 0.0


def test_passant_bref_ignore() -> None:
    tracker = make_tracker()
    changes = feed(tracker, 1, 0.0, 3.0)  # un serveur passe 3 s
    changes += feed(tracker, 0, 3.0, 20.0)
    assert changes == []
    assert tracker.state is TableState.FREE


def test_presence_doit_etre_continue() -> None:
    tracker = make_tracker()
    feed(tracker, 1, 0.0, 6.0)
    feed(tracker, 0, 6.0, 9.0)  # 3 s d'absence > tolérance : le compteur repart de zéro
    changes = feed(tracker, 1, 9.0, 18.0)
    assert changes == []
    changes = feed(tracker, 1, 18.0, 19.2)
    assert [c.type for c in changes] == ["table_occupied"]


def test_micro_coupure_de_detection_toleree() -> None:
    tracker = make_tracker()
    feed(tracker, 1, 0.0, 5.0)
    feed(tracker, 0, 5.0, 5.6)  # 0,6 s sans détection (occultation) < tolérance de 1 s
    changes = feed(tracker, 1, 5.6, 10.2)
    assert [c.type for c in changes] == ["table_occupied"]
    assert changes[0].occupied_since == 0.0


def test_absence_courte_ne_libere_pas() -> None:
    tracker = make_tracker()
    feed(tracker, 2, 0.0, 11.0)
    assert tracker.state is TableState.OCCUPIED

    changes = feed(tracker, 0, 11.0, 31.0)  # 20 s aux toilettes
    changes += feed(tracker, 2, 31.0, 35.0)
    changes += feed(tracker, 0, 35.0, 60.0)  # 25 s : toujours sous le délai
    assert [c.type for c in changes] == []
    assert tracker.state is TableState.OCCUPIED


def test_liberation_apres_le_delai() -> None:
    tracker = make_tracker()
    feed(tracker, 2, 0.0, 11.0)
    changes = feed(tracker, 0, 11.0, 40.8)
    assert changes == []
    changes = feed(tracker, 0, 40.8, 41.4)
    assert [c.type for c in changes] == ["table_freed"]
    assert changes[0].people == 0
    assert tracker.state is TableState.FREE
    assert tracker.occupied_since is None


def test_comptage_stabilise_par_la_mediane() -> None:
    tracker = make_tracker()
    # 3 personnes, avec des occultations ponctuelles (2) et un passant (4).
    pattern = [3, 3, 2, 3, 3, 4, 3, 3, 2, 3]
    changes = []
    for index in range(60):
        changes += tracker.update(pattern[index % len(pattern)], index * 0.2)
    occupied = [c for c in changes if c.type == "table_occupied"]
    assert len(occupied) == 1 and occupied[0].people == 3
    assert [c for c in changes if c.type == "people_changed"] == []


def test_changement_du_nombre_de_personnes() -> None:
    tracker = make_tracker()
    feed(tracker, 2, 0.0, 11.0)
    changes = feed(tracker, 4, 11.0, 20.0)  # deux convives arrivent
    assert [(c.type, c.people) for c in changes] == [("people_changed", 4)]


def test_oscillation_du_comptage_ignoree() -> None:
    """Une personne à moitié cachée fait osciller le comptage 1 ↔ 2 : aucun événement ne doit partir."""
    tracker = make_tracker()
    feed(tracker, 1, 0.0, 11.0)
    changes = []
    for block in range(10):  # alternance 1 / 2 personnes toutes les 3 secondes
        count = 2 if block % 2 else 1
        changes += feed(tracker, count, 11.0 + block * 3, 14.0 + block * 3)
    assert [c for c in changes if c.type == "people_changed"] == []
    assert tracker.people == 1


def test_redimensionnement_des_polygones() -> None:
    polygon = [(100, 200), (380, 200), (380, 420), (100, 420)]
    assert scale_polygon(polygon, (1280, 720), (640, 360)) == [(50, 100), (190, 100), (190, 210), (50, 210)]
    assert scale_polygon(polygon, (1280, 720), (1920, 1080)) == [
        (150, 300),
        (570, 300),
        (570, 630),
        (150, 630),
    ]
    assert scale_polygon(polygon, (1280, 720), (1280, 720)) == polygon


def test_zones_invalides_refusees() -> None:
    with pytest.raises(ValidationError, match="double"):
        ZonesConfig.model_validate(
            {
                "resolution": [1280, 720],
                "tables": [
                    {"label": "T1", "polygon": [[0, 0], [10, 0], [10, 10]]},
                    {"label": "T1", "polygon": [[0, 0], [10, 0], [10, 10]]},
                ],
            }
        )
    with pytest.raises(ValidationError):
        ZonesConfig.model_validate(
            {"resolution": [1280, 720], "tables": [{"label": "T1", "polygon": [[0, 0]]}]}
        )


def detections_at(*centers: tuple[float, float]) -> sv.Detections:
    boxes = np.array([[x - 20, y - 40, x + 20, y + 40] for x, y in centers], dtype=float).reshape(-1, 4)
    return sv.Detections(
        xyxy=boxes,
        confidence=np.full(len(centers), 0.9),
        class_id=np.zeros(len(centers), dtype=int),
    )


def test_moniteur_compte_par_zone_et_redimensionne() -> None:
    zones = ZonesConfig.model_validate(
        {
            "resolution": [1280, 720],
            "tables": [
                {"label": "T1", "polygon": [[0, 0], [640, 0], [640, 720], [0, 720]]},
                {"label": "T2", "polygon": [[640, 0], [1280, 0], [1280, 720], [640, 720]]},
            ],
        }
    )
    # Flux deux fois plus petit que la résolution des zones.
    monitor = TableMonitor(
        zones, (640, 360), occupy_after=10, free_after=30, people_window=5, epoch_offset=1_800_000_000.0
    )
    counts = monitor.count_people(detections_at((100, 180), (200, 180), (500, 180)))
    assert counts == {"T1": 2, "T2": 1}
    assert monitor.count_people(sv.Detections.empty()) == {"T1": 0, "T2": 0}

    events = []
    for index in range(60):
        events += monitor.process(detections_at((100, 180)), index * 0.2)
    assert [(e.table, e.type, e.people) for e in events] == [("T1", "table_occupied", 1)]
    assert events[0].occurred_at.tzinfo is UTC
    assert events[0].occupied_since == datetime.fromtimestamp(1_800_000_000.0, tz=UTC)


def test_zones_layout_sends_coordinates_only() -> None:
    zones = ZonesConfig.model_validate(
        {
            "resolution": [640, 360],
            "tables": [{"label": "T1", "polygon": [[0, 0], [100, 0], [100, 80]]}],
        }
    )

    assert zones_layout(zones) == {
        "resolution": [640, 360],
        "tables": [{"label": "T1", "polygon": [[0, 0], [100, 0], [100, 80]]}],
    }
