# Réglages

Les paramètres se lisent dans `apps/vision/.env` (préfixe `VISION_`) ; une option de ligne de commande
l'emporte toujours. Priorité : **CLI > variable d'environnement > `.env` > valeur par défaut**. Toutes les
valeurs sont validées au démarrage (message clair en cas d'erreur).

## Tous les paramètres

| Variable                    | Option CLI       | Défaut                  | Rôle                                                                        |
| --------------------------- | ---------------- | ----------------------- | --------------------------------------------------------------------------- |
| `VISION_SOURCE`             | `--source`       | `0`                     | Webcam (index), fichier vidéo, `rtsp://…` ou `http://…`                     |
| `VISION_ZONES`              | `--zones`        | `config/zones.json`     | Fichier des zones de tables                                                 |
| `VISION_MODEL`              | `--model`        | `nano`                  | `nano`, `small`, `medium` ou `large` (XL/2XL interdits : licence PML)       |
| `VISION_CONF`               | `--conf`         | `0.5`                   | Seuil de confiance des détections (entre 0 et 1, bornes exclues)            |
| `VISION_DEVICE`             | `--device`       | `auto`                  | `auto` (CUDA > MPS > CPU), `cpu`, `cuda`, `mps`                             |
| `VISION_FPS`                | `--fps`          | `5`                     | Analyses par seconde (max 30)                                               |
| `VISION_OCCUPY_AFTER`       | `--occupy-after` | `10`                    | Secondes de présence continue avant « occupée »                             |
| `VISION_FREE_AFTER`         | `--free-after`   | `30`                    | Secondes d'absence continue avant « libre »                                 |
| `VISION_PEOPLE_WINDOW`      | —                | `5`                     | Fenêtre (s) de la médiane du nombre de personnes                            |
| `VISION_PRESENCE_GAP`       | —                | `1`                     | Micro-coupure de détection tolérée (s) avant de remettre la présence à zéro |
| `VISION_API_URL`            | `--api-url`      | `http://localhost:3000` | Adresse du tableau de bord (https obligatoire hors machine locale)          |
| `VISION_CAMERA_KEY`         | —                | _(aucun)_               | Clé secrète de la caméra, obligatoire sauf en `--dry-run`                   |
| `VISION_HEARTBEAT_INTERVAL` | —                | `30`                    | Secondes entre deux signaux de présence (min 5)                             |
| `VISION_QUEUE_MAX`          | —                | `1000`                  | Taille maximale de la file hors ligne (min 10)                              |
| `VISION_SHOW`               | `--show`         | `false`                 | Fenêtre d'aperçu locale (désactivée par défaut)                             |
| `VISION_DRY_RUN`            | `--dry-run`      | `false`                 | N'envoie rien : affiche les événements dans le terminal                     |
| `VISION_LOG_LEVEL`          | `--log-level`    | `INFO`                  | `DEBUG`, `INFO`, `WARNING`, `ERROR`                                         |

Variable optionnelle hors préfixe : `RF_HOME` change le dossier de cache des poids du modèle
(défaut `~/.roboflow/models`).

## Quand modifier quoi

| Situation                                             | Réglage conseillé                                                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Salle sombre, personnes peu détectées                 | `VISION_CONF=0.35` à `0.4` ; si insuffisant `VISION_MODEL=small` ; éclairer la zone si possible |
| Fausses détections (reflets, manteaux, affiches)      | `VISION_CONF=0.6` ; redessiner les zones plus serrées autour des places                         |
| Caméra éloignée, personnes petites à l'image          | `VISION_MODEL=medium` (ou `large` avec un GPU) ; flux 1280x720 minimum                          |
| Beaucoup de passage (serveurs, file d'attente)        | `VISION_OCCUPY_AFTER=20` à `30`                                                                 |
| Clients qui s'absentent longtemps (terrasse, fumeurs) | `VISION_FREE_AFTER=60` à `120`                                                                  |
| Tables vite débarrassées, rotation rapide             | `VISION_FREE_AFTER=15` à `20`                                                                   |
| Nombre de personnes qui oscille                       | `VISION_PEOPLE_WINDOW=8` à `10`                                                                 |
| Détection qui « clignote » (occultations fréquentes)  | `VISION_PRESENCE_GAP=2`                                                                         |
| Ordinateur peu puissant (FPS moyen < 4)               | `VISION_FPS=2` à `3` (les délais en secondes restent valables) ; garder `nano`                  |
| GPU disponible                                        | `VISION_DEVICE=auto` suffit ; on peut alors passer à `small`/`medium` en gardant 5 analyses/s   |
| Connexion Internet instable                           | `VISION_QUEUE_MAX=5000` (quelques Ko par événement en mémoire)                                  |

Conseil : testez chaque réglage avec `--dry-run --show`, qui affiche les zones (vert = libre, rouge = occupée),
les personnes détectées et le FPS sans rien envoyer.
