# apps/vision — Vision des tables

Service Python qui détecte en temps réel l'occupation des tables et alerte le tableau de bord
(`/dashboard/salle`). Aucune image n'est enregistrée ni envoyée.

Documentation complète : [`docs/vision/`](../../docs/vision/README.md).

## Démarrage rapide

```bash
uv sync                                   # Python 3.15 + dépendances (PyTorch CPU)
cp .env.example .env                      # puis VISION_CAMERA_KEY=… (clé donnée par `pnpm db:seed`)

# Dessiner les zones des tables sur une image du flux
uv run python -m vision.draw_zones --source 0 --out config/zones.json

# Essai sans envoi, avec aperçu
uv run python -m vision --zones config/zones.json --dry-run --show

# Production
uv run python -m vision --zones config/zones.json
```

## Développement

```bash
uv run pytest              # tests de la machine à états et de la configuration
uv run ruff check .        # lint
uv run ruff format .       # formatage
```

| Module          | Rôle                                                    |
| --------------- | ------------------------------------------------------- |
| `config.py`     | Paramètres validés (`.env` + CLI)                       |
| `camera.py`     | Lecture du flux, dernière image uniquement, reconnexion |
| `detector.py`   | RF-DETR, classe « person », choix du périphérique       |
| `tables.py`     | Zones et machine à états                                |
| `publisher.py`  | Envoi au tableau de bord + file hors ligne              |
| `heartbeat.py`  | Signal « caméra en ligne » toutes les 30 s              |
| `overlay.py`    | Aperçu `--show`                                         |
| `draw_zones.py` | Outil de dessin des zones                               |
