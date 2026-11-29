# Limites et évolutions

## Limites actuelles

| Limite                                       | Effet                                                                                | Contournement actuel                                                 |
| -------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| Occultations (personne masquée, dos, poteau) | Comptage sous-estimé ponctuellement                                                  | Médiane sur 5 s, tolérance `presence_gap`, angle de caméra plongeant |
| Une seule caméra exploitée par le dashboard  | Le bandeau d'état n'affiche que la première caméra du restaurant                     | Une caméra couvrant toute la salle                                   |
| Zones qui se chevauchent                     | Une personne au centre d'une intersection compte pour les deux tables                | Dessiner des zones disjointes                                        |
| Présence ≠ client assis                      | Une personne **debout** dans la zone (serveur qui reste, client qui attend) compte   | `occupy_after` élevé, zones serrées sur les places assises           |
| Pas de détection « assis »                   | Le modèle repère des personnes, pas leur posture                                     | Voir piste « estimation de pose »                                    |
| Nouvelles tables                             | Une table ajoutée en base n'apparaît sur une page déjà ouverte qu'après rechargement | Recharger la page                                                    |
| Pas de purge des événements                  | `table_events` grossit indéfiniment                                                  | Purge manuelle (voir RGPD)                                           |
| Une instance par machine du restaurant       | Le service traite une seule source vidéo par processus                               | Un processus par caméra (avec sa clé)                                |

Plusieurs instances Next.js ne posent pas de problème : chacune ouvre sa propre connexion `LISTEN` et reçoit
toutes les notifications.

## Pistes d'évolution

- **Statut « à débarrasser »** : après `table_freed`, marquer la table « à débarrasser » jusqu'à une action du
  personnel (ou la détection d'un passage).
- **« Client en attente de service »** : alerter si une table est occupée depuis X minutes sans passage d'un
  serveur (nécessite de distinguer personnel et clients, par exemple via une zone « service »).
- **Plusieurs caméras par restaurant** : la structure est prête (`cameras.restaurant_id`, clé par caméra, tables
  partagées par libellé). Reste à fusionner les observations d'une même table vue par deux caméras et à afficher
  l'état de chaque caméra.
- **Détection « assis » par estimation de pose** : RF-DETR propose un modèle de points clés
  (`RFDETRKeypointPreview`) ; on pourrait ne compter que les personnes dont hanches et genoux indiquent une
  posture assise.
- **Rétention et purge** automatiques de `table_events` (tâche planifiée, durée configurable).
- **Statistiques** : durée moyenne d'occupation, taux de rotation par service, heures de pointe.
- **Configuration depuis le dashboard** : création des tables et des caméras, rotation de clé, sans script.
- **Accélération** : export ONNX / TensorRT pour les petites machines (à valider sur la version installée de
  `rfdetr`).
