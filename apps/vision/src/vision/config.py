"""Paramètres du service : fichier .env (préfixe VISION_) puis arguments de la ligne de commande.

Ordre de priorité : argument CLI > variable d'environnement > fichier .env > valeur par défaut.
"""

from __future__ import annotations

import argparse
from collections.abc import Sequence
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ModelSize = Literal["nano", "small", "medium", "large"]
DeviceChoice = Literal["auto", "cpu", "cuda", "mps"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="VISION_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        # Une variable laissée vide dans .env (ex. VISION_PREVIEW_PORT=) garde sa valeur par défaut.
        env_ignore_empty=True,
    )

    # Flux vidéo : index de webcam (« 0 »), fichier vidéo, URL RTSP ou HTTP.
    source: str = "0"
    zones: Path = Path("config/zones.json")

    # Détection (RF-DETR, licence Apache 2.0 : tailles nano à large uniquement).
    model: ModelSize = "nano"
    conf: float = Field(default=0.5, gt=0, lt=1)
    device: DeviceChoice = "auto"
    fps: float = Field(default=5.0, gt=0, le=30)

    # Machine à états des tables (secondes).
    occupy_after: float = Field(default=10.0, ge=0)
    free_after: float = Field(default=30.0, ge=0)
    people_window: float = Field(default=5.0, gt=0)
    presence_gap: float = Field(default=1.0, ge=0)

    # Publication vers le tableau de bord.
    api_url: str = "http://localhost:3000"
    camera_key: SecretStr | None = None
    heartbeat_interval: float = Field(default=30.0, ge=5)
    queue_max: int = Field(default=1000, ge=10)

    show: bool = False
    # Aperçu MJPEG local (127.0.0.1 uniquement) affiché par le tableau de bord ; désactivé par défaut.
    preview_port: int | None = Field(default=None, ge=1024, le=65535)
    dry_run: bool = False
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("source")
    @classmethod
    def _source_not_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("la source vidéo ne peut pas être vide")
        return value

    @field_validator("api_url")
    @classmethod
    def _valid_url(cls, value: str) -> str:
        parts = urlsplit(value)
        if parts.scheme not in {"http", "https"} or not parts.netloc:
            raise ValueError("doit être une URL http(s)://…")
        return value.rstrip("/")

    @model_validator(mode="after")
    def _camera_key_required(self) -> Settings:
        key = self.camera_key.get_secret_value() if self.camera_key else ""
        if not self.dry_run and not key.startswith("vk_"):
            raise ValueError(
                "VISION_CAMERA_KEY manquante ou invalide (obligatoire hors --dry-run). "
                "Générez-la avec : pnpm db:seed --rotate-key"
            )
        return self

    @property
    def source_value(self) -> int | str:
        """Index de webcam (entier) ou chemin / URL (chaîne)."""
        return int(self.source) if self.source.isdigit() else self.source


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m vision",
        description="Détecte en temps réel l'occupation des tables et alerte le tableau de bord.",
        argument_default=argparse.SUPPRESS,
    )
    parser.add_argument("--source", help="webcam (0), fichier vidéo, URL rtsp:// ou http://")
    parser.add_argument("--zones", type=Path, help="fichier JSON des zones de tables")
    parser.add_argument("--model", choices=["nano", "small", "medium", "large"], help="taille du modèle")
    parser.add_argument("--conf", type=float, help="seuil de confiance (0-1, défaut 0.5)")
    parser.add_argument("--device", choices=["auto", "cpu", "cuda", "mps"], help="périphérique de calcul")
    parser.add_argument("--fps", type=float, help="analyses par seconde (défaut 5)")
    parser.add_argument("--occupy-after", dest="occupy_after", type=float, help="secondes avant « occupée »")
    parser.add_argument("--free-after", dest="free_after", type=float, help="secondes avant « libre »")
    parser.add_argument("--api-url", dest="api_url", help="URL du tableau de bord")
    parser.add_argument("--show", action="store_true", help="affiche l'aperçu vidéo (désactivé par défaut)")
    parser.add_argument(
        "--preview-port",
        dest="preview_port",
        type=int,
        help="diffuse l'aperçu annoté sur http://127.0.0.1:<port>/stream pour le tableau de bord",
    )
    parser.add_argument(
        "--dry-run", dest="dry_run", action="store_true", help="n'envoie rien, affiche seulement"
    )
    parser.add_argument("--log-level", dest="log_level", choices=["DEBUG", "INFO", "WARNING", "ERROR"])
    parser.add_argument(
        "--env-file",
        dest="env_file",
        type=Path,
        help="fichier de configuration à lire à la place de .env (une caméra par fichier)",
    )
    return parser


def load_settings(argv: Sequence[str] | None = None) -> Settings:
    """Construit les paramètres validés à partir du .env (ou --env-file) et des arguments CLI."""
    overrides = vars(build_parser().parse_args(argv))
    env_file = overrides.pop("env_file", None)
    if env_file is not None:
        if not Path(env_file).is_file():
            raise FileNotFoundError(env_file)
        return Settings(_env_file=env_file, **overrides)  # type: ignore[call-arg]
    return Settings(**overrides)
