"""Envoi des événements au tableau de bord, dans un thread séparé.

- La détection n'est jamais bloquée par le réseau.
- File d'attente hors ligne : si le serveur est injoignable, les événements restent en mémoire
  (taille maximale configurable) et sont renvoyés DANS L'ORDRE dès le retour de la connexion.
- Seuls des statuts partent (table, état, nombre de personnes, horodatage) : jamais d'image.
"""

from __future__ import annotations

import logging
import threading
from collections import deque
from itertools import islice

import httpx

from vision.tables import TableEvent

log = logging.getLogger("vision.publisher")

BATCH_SIZE = 50
RETRY_DELAYS = (1, 2, 5, 10, 30)
# Erreurs définitives : renvoyer le même lot n'y changerait rien (mauvaise clé, données refusées…).
PERMANENT_ERRORS = {400, 401, 403, 404, 413, 422}

_LABELS = {"table_occupied": "occupée", "table_freed": "libérée", "people_changed": "nombre de personnes"}


def describe(event: TableEvent) -> str:
    if event.type == "table_freed":
        return f"Table {event.table} libérée"
    return f"Table {event.table} {_LABELS[event.type]} · {event.people} pers."


class Publisher:
    def __init__(
        self,
        *,
        api_url: str,
        camera_key: str | None,
        camera_id: str | None,
        queue_max: int,
        dry_run: bool,
        timeout: float = 10.0,
    ) -> None:
        self._url = f"{api_url}/api/vision/events"
        self._camera_id = camera_id
        self._dry_run = dry_run
        self._queue: deque[TableEvent] = deque()
        self._queue_max = queue_max
        self._condition = threading.Condition()
        self._stop = threading.Event()
        self._dropped = 0
        self._client = (
            None
            if dry_run
            else httpx.Client(timeout=timeout, headers={"Authorization": f"Bearer {camera_key}"})
        )
        self._thread = threading.Thread(target=self._run, name="publisher", daemon=True)

    @property
    def pending(self) -> int:
        with self._condition:
            return len(self._queue)

    def start(self) -> Publisher:
        if not self._dry_run:
            self._thread.start()
        return self

    def publish(self, events: list[TableEvent]) -> None:
        if not events:
            return
        if self._dry_run:
            for event in events:
                log.info("[dry-run] %s", describe(event))
            return
        with self._condition:
            for event in events:
                if len(self._queue) >= self._queue_max:
                    self._queue.popleft()
                    self._dropped += 1
                self._queue.append(event)
            if self._dropped:
                log.warning(
                    "File pleine (%d) : %d événement(s) le(s) plus ancien(s) abandonné(s)",
                    self._queue_max,
                    self._dropped,
                )
                self._dropped = 0
            self._condition.notify()

    def stop(self, flush_timeout: float = 5.0) -> None:
        """Arrête le thread après avoir tenté d'envoyer les événements en attente."""
        if self._dry_run:
            return
        self._stop.set()
        with self._condition:
            self._condition.notify()
        self._thread.join(timeout=flush_timeout + 1)
        if self.pending:
            log.warning("%d événement(s) non envoyé(s) à l'arrêt", self.pending)
        if self._client:
            self._client.close()

    # ------------------------------------------------------------------ thread d'envoi

    def _run(self) -> None:
        attempt = 0
        offline_since_logged = False
        while True:
            with self._condition:
                while not self._queue and not self._stop.is_set():
                    self._condition.wait(timeout=1.0)
                if not self._queue and self._stop.is_set():
                    return
                batch = list(islice(self._queue, BATCH_SIZE))

            outcome = self._send(batch)
            if outcome in {"sent", "dropped"}:
                with self._condition:
                    for _ in batch:
                        self._queue.popleft()
                if offline_since_logged:
                    log.info("Connexion rétablie : envoi des événements en attente")
                    offline_since_logged = False
                attempt = 0
                continue

            # Échec temporaire : on garde le lot et on réessaie plus tard, dans le même ordre.
            if not offline_since_logged:
                log.warning(
                    "Serveur injoignable : événements conservés en file (%d en attente)", self.pending
                )
                offline_since_logged = True
            if self._stop.is_set():
                return
            delay = RETRY_DELAYS[min(attempt, len(RETRY_DELAYS) - 1)]
            attempt += 1
            self._stop.wait(delay)

    def _send(self, batch: list[TableEvent]) -> str:
        assert self._client is not None
        payload: dict[str, object] = {"events": [event.to_payload() for event in batch]}
        if self._camera_id:
            payload["camera_id"] = self._camera_id
        try:
            response = self._client.post(self._url, json=payload)
        except httpx.HTTPError as error:
            log.debug("Erreur réseau : %s", error)
            return "retry"

        if response.is_success:
            body = response.json()
            for item in body.get("rejected", []):
                log.warning("Événement refusé par le serveur : %s", item.get("reason"))
            log.info("%d événement(s) envoyé(s)", body.get("accepted", 0))
            return "sent"
        if response.status_code in PERMANENT_ERRORS:
            log.error(
                "Envoi refusé (HTTP %d) : %s — lot abandonné", response.status_code, _error_message(response)
            )
            return "dropped"
        log.warning("Erreur serveur (HTTP %d) : nouvel essai plus tard", response.status_code)
        return "retry"


def _error_message(response: httpx.Response) -> str:
    try:
        return str(response.json().get("error", response.text))
    except ValueError:
        return response.text[:200]
