# Installation pas à pas

## 1. Prérequis

| Outil   | Version            | Installation                                                                                               |
| ------- | ------------------ | ---------------------------------------------------------------------------------------------------------- |
| Node.js | 26 LTS             | https://nodejs.org (Windows : `winget install OpenJS.NodeJS.LTS`)                                          |
| pnpm    | via corepack       | `npm i -g corepack@latest && corepack enable pnpm`                                                         |
| Docker  | Desktop / Engine   | https://docs.docker.com/get-docker/ — doit être **démarré**                                                |
| uv      | dernière version   | Windows : `winget install astral-sh.uv` · macOS/Linux : `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Python  | 3.15 (géré par uv) | Rien à faire : `uv` installe la version de `apps/vision/.python-version`                                   |

## 2. Base de données et tableau de bord

Depuis la racine du monorepo :

```bash
pnpm install
cp .env.example .env                          # identifiants PostgreSQL (Docker)
cp apps/web/.env.example apps/web/.env.local  # DATABASE_URL, BETTER_AUTH_SECRET… (voir README racine)
pnpm db:up                                    # PostgreSQL 19 + Mailpit
pnpm db:migrate                               # tables d'authentification + module salle
pnpm dev                                      # http://localhost:3000
```

Créez un compte sur `/signup` et confirmez-le (e-mail visible dans Mailpit : http://localhost:8025).

## 3. Restaurant de démonstration

```bash
pnpm db:seed
```

Crée « Restaurant Démo », la caméra « Caméra salle » et les tables **T1 à T6**, puis affiche :

- `restaurant_id` et `camera_id` ;
- la **clé secrète de la caméra** (`VISION_CAMERA_KEY=vk_…`), **affichée une seule fois** (seule son empreinte
  est en base).

Clé perdue ? `pnpm db:seed --rotate-key` en génère une nouvelle (l'ancienne cesse de fonctionner).

Rattachez ensuite votre compte au restaurant :

```bash
pnpm db:attach-user vous@exemple.fr
```

## 4. Configurer le service vision

```bash
cd apps/vision
uv sync                     # installe Python 3.15 et les dépendances (PyTorch CPU)
cp .env.example .env
```

Dans `apps/vision/.env`, collez la clé : `VISION_CAMERA_KEY=vk_…`. Le fichier `.env` n'est jamais commité et
la clé ne quitte pas la machine du restaurant.

## 5. Choisir la caméra

| Source                        | Valeur de `VISION_SOURCE` / `--source`                  |
| ----------------------------- | ------------------------------------------------------- |
| Webcam de l'ordinateur        | `0` (ou `1`, `2`… pour une autre)                       |
| Fichier vidéo (tests)         | `C:/videos/salle.mp4`                                   |
| Caméra IP                     | `rtsp://utilisateur:motdepasse@192.168.1.20:554/stream` |
| Téléphone Android (IP Webcam) | `http://192.168.1.42:8080/video`                        |

### Utiliser un téléphone Android comme caméra

1. Installez l'application **IP Webcam** (Google Play).
2. Connectez le téléphone au **même Wi-Fi** que l'ordinateur.
3. Dans l'application : _Préférences vidéo → Résolution vidéo_ : **1280x720** conseillé.
4. Touchez **Démarrer le serveur** : l'adresse s'affiche en bas de l'écran (ex. `http://192.168.1.42:8080`).
5. Source à utiliser : cette adresse suivie de **`/video`**.
6. Fixez le téléphone en hauteur, branché sur secteur, avec une vue plongeante sur les tables.

## 6. Dessiner les zones des tables

```bash
uv run python -m vision.draw_zones --source http://192.168.1.42:8080/video --out config/zones.json --camera-id <camera_id>
```

Une image du flux s'affiche (elle n'est pas enregistrée) :

| Action             | Effet                                                                  |
| ------------------ | ---------------------------------------------------------------------- |
| Clic gauche        | Ajoute un coin de la table en cours                                    |
| **Entrée**         | Valide la table ; son nom est demandé dans le terminal (ex. `T1`)      |
| **Retour arrière** | Annule le dernier point (ou la dernière table si aucun point en cours) |
| **S**              | Sauvegarde `config/zones.json`                                         |
| **Échap**          | Quitte                                                                 |

Les noms doivent correspondre aux tables du restaurant (`T1` à `T6` pour la démo). Dessinez la surface où
s'assoient les clients (chaises comprises) : c'est le **centre** de chaque personne détectée qui compte.

Pour un premier essai sans dessiner, `config/zones.example.json` découpe une image 1280x720 en 6 zones (2 lignes
de 3).

## 7. Lancer le service

```bash
uv run python -m vision --zones config/zones.json
# essai sans rien envoyer, avec aperçu :
uv run python -m vision --zones config/zones.json --dry-run --show
```

Au premier lancement, les poids du modèle (≈ 349 Mo) sont téléchargés une fois dans `~/.roboflow/models`.
Les journaux indiquent le périphérique utilisé, la connexion au tableau de bord, le FPS moyen toutes les 30 s et
chaque changement d'état.

### Accélération GPU (facultatif)

- **Par défaut** : PyTorch **CPU** (roues PyPI). Avec le modèle Nano, comptez 2 à 5 analyses/s selon le
  processeur (≈ 350 ms par image sur un portable récent), ce qui suffit pour des délais de 10 s / 30 s.
- **NVIDIA (CUDA)** : remplacez PyTorch par sa version CUDA, par exemple
  `uv pip install torch torchvision --index-url https://download.pytorch.org/whl/cu1XX`
  (le suffixe `cu1XX` dépend de votre pilote : vérifiez la commande exacte sur https://pytorch.org pour la
  version de PyTorch installée).
- **Apple Silicon (MPS)** : rien à faire, MPS est utilisé automatiquement.
- `--device auto` (défaut) choisit **CUDA > MPS > CPU** ; `--device cpu` force le CPU.

## 8. Test de bout en bout

1. `pnpm dev` à la racine ; connectez-vous et ouvrez **`/dashboard/salle`** : 6 cartes vertes, bandeau
   « Caméra salle en ligne » après le démarrage du service, interrupteur **Son** activé (cliquez-le une fois pour
   autoriser le son dans le navigateur).
2. Dans `apps/vision` : `uv run python -m vision --source 0 --zones config/zones.example.json --show`.
3. Asseyez-vous de façon que votre centre soit dans la zone **T1** (en haut à gauche de l'image).
4. Au bout de **10 s** : la carte **T1 devient rouge**, une notification « Table T1 occupée · 1 personne »
   apparaît, un son retentit, le journal ajoute la ligne, le minuteur « Assise depuis… » démarre.
5. Levez-vous et sortez du champ.
6. Au bout de **30 s** : **T1 redevient verte** et le journal affiche « Table T1 libérée ».
7. Arrêtez le service (Ctrl+C) : après 90 s, le bandeau passe à « ⚠️ Caméra hors ligne depuis… ».
