# Fonctionnement

## En deux minutes

1. Le service Python regarde la caméra **5 fois par seconde**.
2. Une IA (RF-DETR) repère les **personnes** sur l'image.
3. Chaque table est une **zone dessinée** sur l'image : on compte les personnes dont le centre tombe dedans.
4. Une table passe **« occupée »** quand quelqu'un y reste **10 s d'affilée** (un serveur qui passe ne compte
   pas), et redevient **« libre »** après **30 s sans personne** (un client parti aux toilettes ne la libère pas).
5. Seul ce **changement d'état** est envoyé au tableau de bord, qui met la carte à jour instantanément, affiche
   une notification et joue un son.

Aucune image n'est enregistrée ni transmise.

## Le pipeline image par image

```mermaid
sequenceDiagram
  autonumber
  participant Cam as Caméra
  participant FS as FrameSource (thread)
  participant Main as Boucle principale (5/s)
  participant Det as RF-DETR
  participant Trk as ByteTrackTracker
  participant Mon as TableMonitor / TableTracker
  participant Pub as Publisher (thread)
  participant API as /api/vision/events
  participant PG as PostgreSQL
  participant Hub as LISTEN (Next.js)
  participant UI as Navigateur

  Cam->>FS: images en continu
  FS->>FS: garde uniquement la dernière image
  Main->>FS: read() — ignore une image déjà traitée
  Main->>Det: image BGR → RGB, predict(threshold=conf)
  Det-->>Main: détections filtrées sur « person »
  Main->>Trk: update(detections)
  Trk-->>Main: personnes confirmées (≥ 2 images)
  Main->>Mon: process(detections, temps monotone)
  Mon->>Mon: comptage par zone (ancre CENTER) → machine à états
  Mon-->>Main: TableEvent (seulement si changement)
  Main->>Pub: publish(events) — non bloquant
  Pub->>API: POST lot d'événements (Bearer clé caméra)
  API->>PG: upsert table_status + insert table_events (transaction)
  PG-->>Hub: trigger → NOTIFY 'salle' (JSON)
  Hub-->>UI: SSE /api/salle/stream (membres du restaurant)
  UI->>UI: store Zustand → carte rouge, toast, son
```

### Les étapes en détail

| Étape       | Fichier                                                               | Ce qui se passe                                                                                                                                                                                           |
| ----------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lecture     | `camera.py`                                                           | Un thread lit le flux en continu et ne conserve que la **dernière** image (tampon OpenCV réduit à 1). L'analyse ne prend jamais de retard, même si elle est plus lente que la caméra.                     |
| Détection   | `detector.py`                                                         | Conversion BGR → RGB, `model.predict(threshold=conf, include_source_image=False)`. On ne garde que la classe « person », dont l'identifiant est lu via `prediction_labels(model)` (jamais codé en dur).   |
| Suivi       | `trackers.ByteTrackTracker`                                           | `minimum_consecutive_frames=2` élimine les fausses détections d'une seule image ; `track_activation_threshold=conf` aligne le suivi sur le seuil de détection.                                            |
| Zones       | `tables.py` (`TableMonitor`)                                          | Une `sv.PolygonZone` par table avec l'ancre **CENTER** : une personne compte pour la table qui contient le centre de sa boîte. Polygones redimensionnés si la résolution du flux diffère de `zones.json`. |
| États       | `tables.py` (`TableTracker`)                                          | Machine à états décrite ci-dessous ; produit un événement uniquement lors d'un changement.                                                                                                                |
| Publication | `publisher.py`                                                        | File en mémoire envoyée par un thread dédié : la détection n'attend jamais le réseau.                                                                                                                     |
| Présence    | `heartbeat.py`                                                        | `POST /api/vision/heartbeat` toutes les 30 s (met à jour `cameras.last_seen_at`).                                                                                                                         |
| Ingestion   | `apps/web/src/lib/vision-ingest.ts`                                   | Authentifie la caméra, valide (Zod), applique les événements dans l'ordre dans une transaction.                                                                                                           |
| Temps réel  | `0002_salle_realtime.sql`, `src/lib/realtime.ts`, `/api/salle/stream` | Triggers `NOTIFY 'salle'` → une connexion `LISTEN` par serveur → diffusion par restaurant en Server-Sent Events.                                                                                          |
| Affichage   | `apps/web/src/app/dashboard/salle/*`                                  | Chargement initial côté serveur, puis store Zustand mis à jour par le flux ; minuteur « assise depuis » rafraîchi chaque seconde.                                                                         |

## La machine à états d'une table

```mermaid
stateDiagram-v2
  [*] --> Libre
  Libre --> Libre: personne / passage bref
  Libre --> Occupée: présence continue ≥ occupy_after (10 s)\n→ table_occupied
  Occupée --> Occupée: nombre stabilisé différent\n→ people_changed
  Occupée --> Occupée: absence < free_after
  Occupée --> Libre: absence continue ≥ free_after (30 s)\n→ table_freed
```

| Paramètre       | Défaut | Rôle                                                                                                                                     |
| --------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `occupy_after`  | 10 s   | Présence **continue** requise pour passer « occupée ». Un serveur qui dépose une assiette (2–5 s) ne déclenche rien.                     |
| `presence_gap`  | 1 s    | Tolérance aux micro-coupures de détection (occultation, flou) : une absence plus courte n'interrompt pas la présence en cours.           |
| `free_after`    | 30 s   | Absence **continue** requise pour libérer la table. Toute présence remet le compteur à zéro.                                             |
| `people_window` | 5 s    | Fenêtre de la **médiane basse** des comptages : un convive masqué une seconde ou un serveur penché ne font pas varier le nombre affiché. |

Détails d'implémentation :

- L'heure d'installation (`occupied_since`) est le **début de la présence**, pas l'instant du basculement : le
  minuteur « assise depuis 12 min » est donc juste.
- Toutes les durées utilisent l'horloge **monotone** (insensible aux changements d'heure) ; la conversion en
  heure UTC n'a lieu qu'au moment de créer l'événement.
- Les instants sont comparés avec des `None` explicites (`if self._presence_since is None`), jamais avec
  `x or now` : un instant égal à `0` est valide (couvert par un test).
- Événements émis : `table_occupied`, `table_freed`, et `people_changed` quand le nombre stabilisé change pendant
  l'occupation.

## Pourquoi 5 analyses par seconde suffisent

- Les décisions se prennent sur des **dizaines de secondes** (10 s, 30 s) : 5 mesures par seconde donnent 50
  observations avant de déclarer une table occupée, largement assez pour lisser les erreurs.
- Des personnes attablées bougent peu : rien à gagner à analyser 30 images par seconde.
- 5 analyses/s est un **plafond**, pas une exigence. Sur un CPU de portable, RF-DETR Nano optimisé prend
  ≈ 350 ms par image (mesuré : 2,5 à 3 analyses/s) : c'est encore 25 à 30 mesures avant de déclarer une table
  occupée, donc suffisant. Un GPU NVIDIA ou Apple Silicon atteint facilement 5 analyses/s.
- La latence totale (≈ 350 ms d'analyse + réseau + SSE, moins d'une seconde) reste négligeable devant le délai
  de 10 s.

## File hors ligne et reconnexions

**Envoi (`publisher.py`)**

- Les événements sont placés dans une file en mémoire (`VISION_QUEUE_MAX`, 1 000 par défaut). Si elle déborde,
  les plus anciens sont abandonnés (avec un avertissement).
- Envoi par **lots de 50**, dans l'ordre. Un lot n'est retiré de la file qu'après succès.
- Serveur injoignable ou erreur 429/5xx : nouvel essai après **1, 2, 5, 10 puis 30 s**, sans perdre l'ordre.
- Erreurs définitives (**400, 401, 403, 404, 413, 422**) : le lot est abandonné et l'erreur journalisée (le
  renvoyer n'y changerait rien).
- Côté serveur, un événement plus ancien que l'état connu (`updated_at > occurred_at`) n'écrase pas l'état ; il
  est quand même ajouté au journal. Les horodatages à plus de **5 min dans le futur** ou de plus de **7 jours**
  sont refusés (horloge déréglée).

**Caméra (`camera.py`)**

- Flux impossible à ouvrir ou coupé : reconnexion après **1, 2, 5 puis 10 s** (maximum), avec journalisation.
- Fichier vidéo : lu **au rythme réel** et **en boucle**, pour simuler un flux en direct.
- Les identifiants éventuels d'une URL RTSP (`rtsp://user:mdp@…`) sont masqués dans les journaux.

**Tableau de bord**

- `EventSource` se reconnecte seul ; après une reconnexion, la page recharge l'état complet
  (`/api/salle/snapshot`) pour rattraper les changements manqués.
- La caméra est affichée « hors ligne » si `last_seen_at` date de plus de **90 s** (3 heartbeats manqués).

## Modèle de données

```mermaid
erDiagram
  restaurants ||--o{ restaurant_members : "membres"
  user ||--o{ restaurant_members : ""
  restaurants ||--o{ cameras : ""
  restaurants ||--o{ dining_tables : ""
  dining_tables ||--|| table_status : "état courant"
  dining_tables ||--o{ table_events : "historique"
```

| Table                | Colonnes principales                                                                                       | Index / contraintes                                          |
| -------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `restaurants`        | `id` (uuid), `name`, `created_at`                                                                          |                                                              |
| `restaurant_members` | `restaurant_id`, `user_id` (→ `user`), `role` (`owner` / `staff`), `created_at`                            | PK (`restaurant_id`, `user_id`), index `user_id`             |
| `cameras`            | `id`, `restaurant_id`, `name`, `api_key_hash`, `last_seen_at`, `created_at`                                | `api_key_hash` unique, index `restaurant_id`                 |
| `dining_tables`      | `id`, `restaurant_id`, `label`, `seats` (nullable)                                                         | `label` unique par restaurant, index `restaurant_id`         |
| `table_status`       | `table_id` (PK), `restaurant_id`, `status` (`free` / `occupied`), `people`, `occupied_since`, `updated_at` | index `restaurant_id`, `people` entre 0 et 100               |
| `table_events`       | `id`, `restaurant_id`, `table_id`, `type`, `people`, `created_at` (heure de l'événement)                   | index (`restaurant_id`, `created_at desc`), index `table_id` |

Migrations : `apps/web/drizzle/0001_salle.sql` (tables) et `0002_salle_realtime.sql` (triggers).

## Sécurité (équivalent des règles RLS)

La base est locale et interrogée uniquement par le serveur Next.js ; les règles d'accès sont donc appliquées
**côté serveur**, à chaque requête :

| Règle                                                         | Mise en œuvre                                                                                                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un utilisateur ne voit que les restaurants dont il est membre | Toute lecture passe par `src/lib/salle.ts` ; `isRestaurantMember(userId, restaurantId)` est vérifié par la page, `/api/salle/stream` et `/api/salle/snapshot`. |
| Session toujours valide pendant le temps réel                 | Le flux SSE revérifie la session et l'appartenance **toutes les 5 min** et se ferme sinon (le navigateur est renvoyé vers `/login`).                           |
| Aucune écriture depuis le navigateur                          | Il n'existe **aucune** route ni Server Action d'écriture sur `table_status`, `table_events` ou `cameras`.                                                      |
| Seul le service vision écrit                                  | `/api/vision/events` et `/api/vision/heartbeat` exigent `Authorization: Bearer <clé caméra>`. Seule l'empreinte **SHA-256** de la clé est stockée.             |
| Une caméra n'écrit que pour son restaurant                    | Le restaurant est déduit de la clé ; les tables sont cherchées par libellé **dans ce restaurant** ; un `camera_id` incohérent est refusé (403).                |
| Cohérence restaurant ↔ table                                  | Trigger `salle_check_table_restaurant` sur `table_status` et `table_events` (`search_path` fixé).                                                              |
| Aucune fuite par le temps réel                                | Le message `NOTIFY` ne contient que l'état utile (jamais `api_key_hash`) et n'est relayé qu'aux membres du restaurant concerné.                                |
| Entrées validées                                              | Zod : 200 événements maximum par requête, corps ≤ 256 Kio, `people` entre 0 et 100, libellés ≤ 50 caractères.                                                  |
