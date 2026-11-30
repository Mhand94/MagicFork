"""Signal « caméra en ligne » envoyé toutes les 30 s (met à jour cameras.last_seen_at).

Le signal transporte aussi les zones des tables dans l'image (zones.json) : le tableau de bord s'en
sert pour créer le plan de salle automatiquement. Aucune image n'est envoyée, seulement des coordonnées.

Le tableau de bord affiche « caméra hors ligne » si aucun signal n'arrive pendant 90 s.
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass

import httpx

log = logging.getLogger("vision.heartbeat")


class InvalidCameraKeyError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class ServerInfo:
    restaurant: str
    camera: str
    camera_id: str
    tables: list[str]


class Heartbeat:
    def __init__(
        self,
        *,
        api_url: str,
        camera_key: str,
        camera_id: str | None,
        interval: float,
        layout: dict[str, object] | None = None,
    ) -> None:
        self._url = f"{api_url}/api/vision/heartbeat"
        self._camera_id = camera_id
        self._layout = layout
        self._interval = interval
        self._client = httpx.Client(timeout=10.0, headers={"Authorization": f"Bearer {camera_key}"})
        self._stop = threading.Event()
        self._online: bool | None = None
        self._thread = threading.Thread(target=self._run, name="heartbeat", daemon=True)

    def beat(self) -> ServerInfo | None:
        """Envoie un signal. Renvoie les infos du serveur, None s'il est injoignable.

        Lève InvalidCameraKeyError si la clé est refusée (configuration à corriger).
        """
        body: dict[str, object] = {"camera_id": self._camera_id} if self._camera_id else {}
        if self._layout:
            body["layout"] = self._layout
        try:
            response = self._client.post(self._url, json=body)
        except httpx.HTTPError:
            self._set_online(False)
            return None
        if response.status_code in {401, 403}:
            try:
                detail = response.json().get("error", "")
            except ValueError:
                detail = ""
            raise InvalidCameraKeyError(detail or "clé de caméra refusée")
        if not response.is_success:
            self._set_online(False)
            return None
        self._set_online(True)
        data = response.json()
        return ServerInfo(
            restaurant=data["restaurant"]["name"],
            camera=data["camera"]["name"],
            camera_id=data["camera"]["id"],
            tables=list(data.get("tables", [])),
        )

    def _set_online(self, online: bool) -> None:
        if online == self._online:
            return
        if online:
            log.info("Signal de présence reçu par le tableau de bord")
        else:
            log.warning("Tableau de bord injoignable : la caméra y apparaîtra hors ligne")
        self._online = online

    def start(self) -> Heartbeat:
        self._thread.start()
        return self

    def stop(self) -> None:
        self._stop.set()
        self._thread.join(timeout=5)
        self._client.close()

    def _run(self) -> None:
        while not self._stop.wait(self._interval):
            try:
                self.beat()
            except InvalidCameraKeyError as error:
                log.error("Clé de caméra refusée : %s", error)
