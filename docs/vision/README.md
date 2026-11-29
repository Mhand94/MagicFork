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
