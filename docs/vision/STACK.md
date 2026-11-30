# Stack du module Vision des tables

Le produit étant destiné à être **revendu**, seules des licences permissives (MIT, Apache 2.0, BSD) sont
retenues pour les composants choisis. Versions vérifiées le 29/11/2026.

## Service Python (`apps/vision`)

Python **3.15.2** (géré par uv 0.13.10).

| Outil               | Version   | Licence                      | Rôle dans le module                                             | Pourquoi ce choix                                                                       |
| ------------------- | --------- | ---------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `rfdetr`            | 1.12.1    | Apache 2.0                   | Détection des personnes (modèle RF-DETR Nano par défaut)        | Précis et rapide en temps réel, licence commerciale libre pour les tailles Nano à Large |
| `torch`             | 2.15.0    | BSD / Apache 2.0 (composite) | Moteur d'inférence (CPU par défaut, CUDA ou MPS si disponible)  | Requis par RF-DETR ; roues Python 3.15 disponibles                                      |
| `torchvision`       | 0.29.2    | BSD                          | Opérations d'image pour PyTorch                                 | Dépendance de RF-DETR                                                                   |
| `supervision`       | 0.32.3    | MIT                          | Zones polygonales (`PolygonZone`, ancre `CENTER`), `Detections` | Standard de fait pour la géométrie des détections                                       |
| `trackers`          | **2.7.0** | Apache 2.0                   | Suivi ByteTrack (`ByteTrackTracker`)                            | ByteTrack a quitté `supervision` (0.32) pour ce paquet Roboflow — voir note ci-dessous  |
| `opencv-python`     | 5.1.0.95  | Apache 2.0                   | Lecture des flux (webcam, fichier, RTSP, HTTP), aperçu `--show` | Lit toutes les sources vidéo courantes                                                  |
| `numpy`             | 2.5.5     | BSD-3-Clause                 | Tableaux d'images et de polygones                               | Base de l'écosystème                                                                    |
| `httpx`             | 0.29.0    | BSD-3-Clause                 | Envoi des événements et du heartbeat au tableau de bord         | Client HTTP moderne avec délais d'attente ; remplace le client Supabase                 |
| `pydantic-settings` | 2.16.3    | MIT                          | Paramètres validés (`.env` + CLI)                               | Validation stricte et messages clairs                                                   |
| `python-dotenv`     | 1.2.4     | BSD-3-Clause                 | Lecture du fichier `.env`                                       | Utilisé par pydantic-settings                                                           |
| `pytest` (dev)      | 9.2.0     | MIT                          | Tests de la machine à états et de la configuration              | Standard                                                                                |
| `ruff` (dev)        | 0.17.6    | MIT                          | Lint + formatage                                                | Rapide, un seul outil                                                                   |

### Points de version à connaître

- **`trackers` 2.7.0 au lieu de 2.7.1** : `trackers` 2.7.1 exige `pydeprecate>=0.12` alors que `rfdetr` 1.12.1
  exige `pydeprecate<0.10`. Les deux dernières versions sont incompatibles ; la 2.7.0 (publiée le 05/11/2026)
  ne diffère que par cette contrainte. Choix validé par le porteur du projet. Conséquence : `pydeprecate` reste
  en 0.9.0. À réévaluer à la prochaine version de `rfdetr`.
- **ByteTrack** n'est plus dans `supervision` 0.32 (`sv.ByteTrack` n'existe plus) : il est fourni par le paquet
  `trackers` (`from trackers import ByteTrackTracker`), que `supervision` importe lui-même.
- **`optimize_for_inference`** n'existe pas dans `rfdetr` 1.12.1 (seul subsiste `remove_optimized_model`,
  marqué « legacy »). L'optimisation passe désormais par `model.inference(compile=True)`, qui renvoie un
  prédicteur compilé (TorchScript sur CPU, CUDA Graph sur NVIDIA) : c'est ce qu'utilise `detector.py`, avec repli
  sur le modèle standard si la compilation échoue. Mesuré sur le poste de développement (CPU, image 640×480) :
  **487 ms → 351 ms** par image. PyTorch 2.15 signale que le traçage TorchScript « peut casser » sous Python 3.14+ :
  il fonctionne aujourd'hui, et le service repasse automatiquement sur le modèle standard s'il échoue.
- Le dictionnaire COCO est `rfdetr.assets.coco_classes.COCO_CLASSES` (identifiants creux : `person` = 1). Le
  service ne code rien en dur : l'identifiant de « person » est lu via `rfdetr.utilities.class_names.prediction_labels(model)`,
  la même table que celle utilisée par `predict()`.

## Tableau de bord (`apps/web`)

| Outil                        | Version        | Licence    | Rôle dans le module                                                                                    |
| ---------------------------- | -------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| `next`                       | 16.4.6         | MIT        | Page `/dashboard/salle`, API d'ingestion, flux SSE (route handlers)                                    |
| `react` / `react-dom`        | 19.3.1         | MIT        | Interface                                                                                              |
| `drizzle-orm`                | 0.45.4         | Apache 2.0 | Schéma, requêtes typées, migrations (`drizzle-kit` 0.31.11)                                            |
| `postgres` (postgres.js)     | 4.1.1          | Unlicense  | Pilote PostgreSQL + `LISTEN` pour le temps réel                                                        |
| `better-auth`                | 1.7.29         | MIT        | Session de l'utilisateur (accès réservé aux membres du restaurant)                                     |
| `zustand`                    | 5.1.0          | MIT        | État du plan de salle côté navigateur, préférence « son » persistée                                    |
| `motion`                     | 14.14.0        | MIT        | Animations : entrée de page, chiffres animés, halo de changement d'état, journal, changement de caméra | Bibliothèque d'animation de référence pour React 19, respecte « réduire les animations » |
| `@phosphor-icons/react`      | 2.1.10         | MIT        | Icônes de toute l'interface (import `/ssr`, compatible composants serveur)                             | Jeu cohérent de 6 graisses (regular, fill, duotone…), remplace Lucide                    |
| `sonner`                     | 2.0.8          | MIT        | Notifications « Table T4 occupée · 2 personnes »                                                       |
| shadcn/ui + `@base-ui/react` | 4.23.1 / 1.9.0 | MIT        | Composants `Card`, `Badge`, `Switch`, `Skeleton`                                                       |
| `zod`                        | 4.6.7          | MIT        | Validation des événements reçus et des notifications PostgreSQL                                        |
| PostgreSQL (Docker)          | 19.0           | PostgreSQL | Base locale, triggers `NOTIFY`                                                                         |

## Alternatives écartées

| Alternative                                | Raison                                                                                                      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Ultralytics YOLO (`ultralytics`)           | Licence **AGPL-3.0** : imposerait de publier le code du produit ou d'acheter une licence commerciale        |
| RF-DETR **XL / 2XL**                       | Licence **PML** (non Apache) ; les tailles Nano à Large suffisent pour compter des personnes                |
| Supabase Realtime                          | Le projet utilise une base PostgreSQL locale : remplacé par `LISTEN/NOTIFY` + Server-Sent Events            |
| Client Python `supabase`                   | Plus de Supabase : `httpx` vers l'API d'ingestion, avec une clé par caméra (aucun accès direct à la base)   |
| Interrogation périodique (polling)         | Latence et charge inutiles : SSE pousse chaque changement immédiatement                                     |
| WebSockets                                 | Communication à sens unique suffisante ; SSE passe par HTTP, se reconnecte seul et respecte la CSP `'self'` |
| Reconnaissance faciale / ré-identification | Inutile au besoin et contraire au RGPD : seule la présence anonyme compte                                   |

## Annexe : licences de toutes les dépendances Python installées

Relevé par `importlib.metadata` dans `apps/vision/.venv` (dépendances transitives incluses).

| Paquet             | Version    | Licence                                             |
| ------------------ | ---------- | --------------------------------------------------- |
| annotated-doc      | 0.0.7      | MIT                                                 |
| annotated-types    | 0.8.0      | MIT                                                 |
| anyio              | 4.16.0     | MIT                                                 |
| av                 | 19.0.2     | BSD-3-Clause (embarque FFmpeg, LGPL)                |
| certifi            | 2026.11.20 | **MPL 2.0**                                         |
| charset-normalizer | 3.5.3      | MIT                                                 |
| click              | 8.5.1      | BSD-3-Clause                                        |
| colorama           | 0.4.6      | BSD                                                 |
| contourpy          | 1.4.0      | BSD-3-Clause                                        |
| cycler             | 0.12.1     | BSD                                                 |
| defusedxml         | 0.7.1      | PSF                                                 |
| filelock           | 4.3.2      | MIT                                                 |
| fonttools          | 4.69.1     | MIT                                                 |
| fsspec             | 2026.9.0   | BSD-3-Clause                                        |
| h11                | 0.16.0     | MIT                                                 |
| hf-xet             | 1.8.0      | Apache 2.0                                          |
| httpcore           | 1.0.9      | BSD-3-Clause                                        |
| httpcore2          | 2.16.2     | BSD-3-Clause                                        |
| httpx              | 0.29.0     | BSD-3-Clause                                        |
| httpx2             | 2.16.2     | BSD-3-Clause                                        |
| huggingface_hub    | 2.5.0      | Apache 2.0                                          |
| idna               | 3.20       | BSD-3-Clause                                        |
| iniconfig          | 2.3.1      | MIT                                                 |
| jinja2             | 3.1.6      | BSD                                                 |
| jsonargparse       | 4.53.0     | MIT                                                 |
| kiwisolver         | 1.5.1      | BSD                                                 |
| markdown-it-py     | 4.3.0      | MIT                                                 |
| markupsafe         | 3.0.4      | BSD-3-Clause                                        |
| matplotlib         | 3.11.2     | PSF (licence matplotlib, permissive)                |
| mdurl              | 0.1.2      | MIT                                                 |
| mpmath             | 1.3.0      | BSD                                                 |
| networkx           | 3.7        | BSD-3-Clause                                        |
| numpy              | 2.5.5      | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0  |
| opencv-python      | 5.1.0.95   | Apache 2.0 (embarque FFmpeg, LGPL)                  |
| packaging          | 26.4       | Apache 2.0 OR BSD-2-Clause                          |
| pillow             | 13.0.0     | MIT-CMU                                             |
| pluggy             | 1.7.0      | MIT                                                 |
| pydantic           | 2.14.4     | MIT                                                 |
| pydantic-settings  | 2.16.3     | MIT                                                 |
| pydantic_core      | 2.50.5     | MIT                                                 |
| pydeprecate        | 0.9.0      | Apache 2.0                                          |
| pygments           | 2.21.0     | BSD-2-Clause                                        |
| pyparsing          | 3.3.3      | MIT                                                 |
| pytest             | 9.2.0      | MIT                                                 |
| python-dateutil    | 4.0.0      | BSD-3-Clause                                        |
| python-dotenv      | 1.2.4      | BSD-3-Clause                                        |
| pyyaml             | 6.0.4      | MIT                                                 |
| regex              | 2026.11.25 | Apache 2.0 AND CNRI-Python                          |
| requests           | 2.34.2     | Apache 2.0                                          |
| rfdetr             | 1.12.1     | Apache 2.0                                          |
| rich               | 15.0.0     | MIT                                                 |
| ruff               | 0.17.6     | MIT                                                 |
| safetensors        | 0.8.0      | Apache 2.0                                          |
| scipy              | 1.18.1     | BSD                                                 |
| setuptools         | 84.2.1     | MIT                                                 |
| shellingham        | 1.5.4      | ISC                                                 |
| supervision        | 0.32.3     | MIT                                                 |
| sympy              | 1.14.0     | BSD                                                 |
| tokenizers         | 0.23.3     | Apache 2.0                                          |
| torch              | 2.15.0     | Apache 2.0, BSD-2/3-Clause, BSL-1.0, ISC, MIT, Zlib |
| torchvision        | 0.29.2     | BSD                                                 |
| tqdm               | 4.70.1     | **MPL-2.0 AND MIT**                                 |
| trackers           | 2.7.0      | Apache 2.0                                          |
| transformers       | 5.24.1     | Apache 2.0                                          |
| truststore         | 0.10.5     | MIT                                                 |
| typer              | 0.29.3     | MIT                                                 |
| typing-inspection  | 0.4.5      | MIT                                                 |
| typing_extensions  | 4.16.0     | PSF-2.0                                             |
| tzdata             | 2026.6     | Apache 2.0                                          |
| urllib3            | 2.8.0      | MIT                                                 |

### Points de vigilance (non bloquants)

- **`certifi` et `tqdm` (MPL 2.0)** : copyleft _faible_, au niveau du fichier. Utilisation commerciale permise
  sans publier votre code ; seules d'éventuelles modifications de ces fichiers devraient être publiées. Ce sont
  des dépendances indirectes, utilisées telles quelles.
- **`opencv-python` et `av`** embarquent des binaires **FFmpeg (LGPL)** liés dynamiquement : usage commercial
  permis ; conserver les mentions de licence lors d'une redistribution.
- Aucune dépendance **GPL** ou **AGPL** n'est installée.
