# Dépannage

Commencez toujours par lancer `uv run python -m vision --dry-run --show --log-level DEBUG` : l'aperçu montre
ce que voit le service (zones, personnes détectées, FPS) sans rien envoyer.

## Le flux ne s'ouvre pas

Journal : `Impossible d'ouvrir … : nouvelle tentative dans N s`.

- **Webcam** : fermez les autres applications qui l'utilisent (visio, navigateur) ; essayez `--source 1`.
  Windows : _Paramètres → Confidentialité → Caméra_ doit autoriser les applications de bureau.
- **IP Webcam (Android)** : téléphone et ordinateur sur le **même Wi-Fi** ; l'URL se termine par `/video` ;
  ouvrez `http://IP:8080` dans un navigateur pour vérifier ; désactivez la mise en veille du téléphone.
- **RTSP** : testez l'URL dans VLC (_Média → Ouvrir un flux réseau_). Identifiants avec caractères spéciaux :
  encodez-les (`@` → `%40`).
- Le service se reconnecte seul (1, 2, 5 puis 10 s) : inutile de le relancer après une coupure.

## FPS trop bas

Le FPS moyen est journalisé toutes les 30 s (`FPS moyen : … (inférence … ms)`).

- Gardez le modèle **nano** et baissez `VISION_FPS` à 2–3 : les délais (10 s / 30 s) restent valables.
- Vérifiez `Périphérique de calcul : …` au démarrage ; avec une carte NVIDIA, installez PyTorch CUDA
  (voir [INSTALLATION.md](./INSTALLATION.md#accélération-gpu-facultatif)).
- Désactivez `--show` en production.
- Fermez les applications lourdes ; branchez le portable sur secteur.

## Faux positifs (table occupée sans client)

- Montez `VISION_CONF` (0.6) et/ou `VISION_OCCUPY_AFTER` (20 s).
- Resserrez la zone sur les places assises : un serveur debout au bord de la zone ne doit pas y avoir son centre.
- Évitez qu'une zone couvre un passage, une porte ou un miroir.
- Vérifiez dans l'aperçu ce qui est détecté (boîtes violettes).

## La table ne se libère pas

- Toute détection dans la zone remet le compteur d'absence à zéro : un objet pris pour une personne (manteau sur
  une chaise, affiche) garde la table occupée. Repérez-le avec `--show`, montez `VISION_CONF` ou redessinez la zone.
- Zone qui déborde sur une table voisine ou un passage : redessinez-la.
- Le délai est de `VISION_FREE_AFTER` (30 s) d'absence **continue** : c'est voulu.

## « Caméra hors ligne » sur le tableau de bord

Affiché quand aucun signal n'est reçu depuis 90 s.

- Le service tourne-t-il ? Ses journaux indiquent-ils `Tableau de bord injoignable` ?
- `VISION_API_URL` pointe-t-elle vers le bon serveur (et le bon port) ?
- Pare-feu de la machine du restaurant : autorisez les connexions sortantes vers le tableau de bord.
- Pendant une coupure réseau, les événements sont conservés et renvoyés à la reconnexion.

## Clé refusée (HTTP 401) ou caméra incohérente (403)

- `Clé de caméra refusée par le tableau de bord` : la clé de `.env` ne correspond à aucune caméra. Régénérez-la
  avec `pnpm db:seed --rotate-key` et recopiez-la (elle n'est affichée qu'une fois).
- 403 `camera_id ne correspond pas…` : le `camera_id` de `zones.json` n'est pas celui de la clé. Corrigez-le ou
  mettez `null`.
- Au démarrage, `VISION_CAMERA_KEY manquante ou invalide` : la clé doit commencer par `vk_`.

## Tables inconnues

Journal : `Tables absentes du tableau de bord (ignorées par le serveur) : …` ou
`Événement refusé par le serveur : table « X » inconnue pour ce restaurant`.

Les noms de `zones.json` doivent correspondre exactement (majuscules comprises) aux tables du restaurant
(`T1` à `T6` pour la démo). Renommez les zones ou créez les tables correspondantes.

## Horloge décalée

`Événement refusé : horodatage hors limites` : l'heure de la machine du restaurant est décalée de plus de 5 min
dans le futur, ou l'événement a plus de 7 jours. Activez la synchronisation automatique de l'heure (NTP).

## Premier lancement très long

Les poids du modèle (≈ 349 Mo pour Nano) sont téléchargés une fois depuis `repo.roboflow.com` dans
`~/.roboflow/models` (modifiable avec la variable `RF_HOME`). Un téléchargement interrompu laisse un fichier
`.tmp` : supprimez-le et relancez. Les lancements suivants sont immédiats.

## Port 3000 déjà utilisé

Une autre application occupe le port du tableau de bord. Lancez le web sur un autre port
(`pnpm --filter web exec next dev --port 3100`) et mettez à jour **les deux** adresses :
`BETTER_AUTH_URL=http://localhost:3100` dans `apps/web/.env.local` et `VISION_API_URL=http://localhost:3100`
dans `apps/vision/.env`.

## Le tableau de bord ne se met pas à jour

- Indicateur « Reconnexion… » : le flux temps réel est coupé ; il se rétablit seul et recharge l'état complet.
- « Aucun restaurant rattaché » : lancez `pnpm db:attach-user <votre-email>`.
- Pas de son : cliquez une fois l'interrupteur **Son** (les navigateurs exigent une interaction avant de jouer
  un son).
