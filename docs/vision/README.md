# Module « Vision des tables »

Une caméra filme la salle, une IA détecte **en temps réel** quand des clients s'installent à une table, et le
gérant est **alerté instantanément** sur son tableau de bord (`/dashboard/salle`) : carte rouge, notification et
son.

**Aucune image ni vidéo ne quitte la machine du restaurant.** Seuls des statuts (table, état, nombre de
personnes, horodatage) sont envoyés.

## Architecture

```mermaid
flowchart LR
  CAM["📷 Caméra<br/>webcam · IP Webcam · RTSP"] --> PY

  subgraph PY["apps/vision (Python, machine du restaurant)"]
    direction TB
    F[FrameSource<br/>dernière image] --> D[RF-DETR Nano<br/>personnes]
    D --> T[ByteTrack<br/>suivi]
    T --> Z[Zones + machine à états]
    Z --> P[Publisher<br/>file hors ligne]
    H[Heartbeat 30 s]
  end

  P -- "POST /api/vision/events<br/>Bearer clé caméra" --> API
  H -- "POST /api/vision/heartbeat" --> API

  subgraph WEB["apps/web (Next.js)"]
    API[API d'ingestion] --> DB[(PostgreSQL<br/>table_status · table_events · cameras)]
    DB -- "triggers → NOTIFY 'salle'" --> L[LISTEN<br/>src/lib/realtime.ts]
    L --> SSE["SSE /api/salle/stream"]
  end

  SSE --> UI["Navigateur /dashboard/salle<br/>store Zustand → cartes, toast, son"]
```

## Démarrage en 5 commandes

```bash
pnpm db:up && pnpm db:migrate                      # 1. PostgreSQL + Mailpit, tables
pnpm db:seed                                       # 2. « Restaurant Démo », 6 tables, clé caméra (affichée une fois)
pnpm db:attach-user vous@exemple.fr                # 3. rattache votre compte au restaurant
cd apps/vision && cp .env.example .env             # 4. puis coller VISION_CAMERA_KEY=… dans .env
uv run python -m vision --zones config/zones.json  # 5. lance la détection
```

Puis ouvrez `/dashboard/salle` (le serveur web doit tourner : `pnpm dev` à la racine).

## Documentation

| Fichier                                                | Contenu                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| [STACK.md](./STACK.md)                                 | Outils, versions, licences, alternatives écartées                  |
| [FONCTIONNEMENT.md](./FONCTIONNEMENT.md)               | Pipeline, machine à états, file hors ligne, données, sécurité      |
| [INSTALLATION.md](./INSTALLATION.md)                   | Pas à pas complet, téléphone comme caméra, zones, test bout à bout |
| [REGLAGES.md](./REGLAGES.md)                           | Tous les paramètres et quand les modifier                          |
| [DEPANNAGE.md](./DEPANNAGE.md)                         | Problèmes fréquents et solutions                                   |
| [RGPD.md](./RGPD.md)                                   | Données collectées, obligations du restaurant                      |
| [LIMITES-ET-EVOLUTIONS.md](./LIMITES-ET-EVOLUTIONS.md) | Limites actuelles et pistes d'évolution                            |

## Mode démonstration (sans caméra)

Pour présenter le tableau de bord sans caméra ni IA, le simulateur joue un service réaliste : caméra en ligne,
tables déjà occupées depuis quelques minutes, puis arrivées, départs et changements de couverts toutes les
12 à 30 secondes. Il passe par la **même API** que le service vision : le temps réel, les notifications et le
son fonctionnent exactement comme en production.

```bash
pnpm dev            # le tableau de bord doit tourner
pnpm demo:salle     # Ctrl+C pour arrêter
```

Options (depuis `apps/vision`) : `uv run python -m vision.demo --speed 2` (deux fois plus vite),
`--occupancy 0.8` (salle plus remplie), `--seed 42` (démo reproductible).

## Démonstration avec deux caméras de vidéosurveillance (recommandé)

Deux services vision tournent en parallèle, chacun sur une vidéo en plongée, et le tableau de bord
(`/dashboard/salle`) affiche la caméra choisie en grand, les autres en vignettes, toutes analysées en direct.

| Caméra           | Vidéo (`apps/vision/config/demo/`) | Zones                         | Tables                                   |
| ---------------- | ---------------------------------- | ----------------------------- | ---------------------------------------- |
| Salle principale | `cctv-coworking-cafe.webm`         | `zones.salle-principale.json` | T1, T2 (un client entre et s'assoit), T3 |
| Mezzanine        | `cctv-groupe-table.webm`           | `zones.mezzanine.json`        | T4 (groupe de 3), T5, T6                 |

```bash
pnpm db:seed --rotate-key --write-env   # 2 caméras, clés écrites dans apps/vision/.env et .env.mezzanine
# apps/web/.env.local :
#   VISION_PREVIEW_URLS=http://127.0.0.1:8765/stream,http://127.0.0.1:8766/stream
pnpm dev          # tableau de bord
pnpm demo:video   # les deux caméras (config/cameras.demo.json), Ctrl+C pour tout arrêter
```

- Les vidéos de démonstration `cctv-*.webm` sont des aperçus Shutterstock filigranés, présents dans le dépôt
  (`config/demo/`) pour les essais uniquement : achetez la licence avant toute présentation publique ou
  commerciale, et retirez-les du dépôt si leur éditeur le demande.
- Délais raccourcis pour des vidéos de 8 à 10 s : `--occupy-after 2 --free-after 3` (en production : 10 s / 30 s).
- Les cœurs du processeur sont partagés entre les caméras : sur CPU, comptez environ 1 analyse par seconde
  et par caméra, ce qui suffit pour ces délais.
- Les aperçus (`--preview-port`) écoutent uniquement sur `127.0.0.1`, n'enregistrent rien et restent
  désactivés par défaut.
