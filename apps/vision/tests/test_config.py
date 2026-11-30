"""Tests des paramètres (.env + CLI)."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from vision.config import load_settings

VALID_KEY = "vk_" + "a" * 43


@pytest.fixture(autouse=True)
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Chaque test s'exécute dans un dossier vide, sans variable VISION_* héritée."""
    monkeypatch.chdir(tmp_path)
    for name in list(__import__("os").environ):
        if name.startswith("VISION_"):
            monkeypatch.delenv(name)
    return tmp_path


def test_valeurs_par_defaut_en_dry_run() -> None:
    settings = load_settings(["--dry-run"])
    assert settings.source_value == 0
    assert settings.model == "nano"
    assert settings.conf == 0.5
    assert settings.fps == 5
    assert settings.occupy_after == 10
    assert settings.free_after == 30
    assert settings.show is False  # aperçu vidéo désactivé par défaut (RGPD)


def test_cle_obligatoire_hors_dry_run() -> None:
    with pytest.raises(ValidationError, match="VISION_CAMERA_KEY"):
        load_settings([])


def test_fichier_env_puis_cli_prioritaire(isolated_env: Path) -> None:
    (isolated_env / ".env").write_text(
        f"VISION_CAMERA_KEY={VALID_KEY}\nVISION_SOURCE=rtsp://cam.local/stream\nVISION_FPS=8\n",
        encoding="utf-8",
    )
    settings = load_settings(["--fps", "3", "--occupy-after", "15"])
    assert settings.source_value == "rtsp://cam.local/stream"
    assert settings.fps == 3  # la CLI l'emporte sur le .env
    assert settings.occupy_after == 15
    assert settings.camera_key is not None and settings.camera_key.get_secret_value() == VALID_KEY
    assert VALID_KEY not in repr(settings)  # la clé n'apparaît jamais dans les journaux


@pytest.mark.parametrize(
    "args",
    [
        ["--dry-run", "--conf", "1.5"],
        ["--dry-run", "--fps", "0"],
        ["--dry-run", "--occupy-after", "-1"],
        ["--dry-run", "--api-url", "ftp://exemple"],
        ["--dry-run", "--source", "  "],
    ],
)
def test_valeurs_invalides_refusees(args: list[str]) -> None:
    with pytest.raises(ValidationError):
        load_settings(args)


def test_modele_xl_interdit() -> None:
    """Les tailles XL / 2XL de RF-DETR ne sont pas sous licence Apache 2.0."""
    with pytest.raises(SystemExit):
        load_settings(["--dry-run", "--model", "xlarge"])


def test_url_api_normalisee() -> None:
    settings = load_settings(["--dry-run", "--api-url", "https://app.exemple.fr/"])
    assert settings.api_url == "https://app.exemple.fr"


def test_description_de_source_sans_identifiants() -> None:
    from vision.camera import describe_source

    assert describe_source("rtsp://admin:secret@192.168.1.20:554/live") == "rtsp://192.168.1.20:554/live"
    assert describe_source(0) == "webcam 0"


def test_variable_vide_ignoree(isolated_env: Path) -> None:
    (isolated_env / ".env").write_text("VISION_PREVIEW_PORT=\nVISION_FPS=\n", encoding="utf-8")
    settings = load_settings(["--dry-run"])
    assert settings.preview_port is None
    assert settings.fps == 5


def test_port_apercu() -> None:
    assert load_settings(["--dry-run", "--preview-port", "8765"]).preview_port == 8765
    with pytest.raises(ValidationError):
        load_settings(["--dry-run", "--preview-port", "80"])  # ports privilégiés refusés
