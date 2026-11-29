# Vie privée (RGPD)

> Ce document décrit le fonctionnement technique du module et les points d'attention usuels. **Il ne constitue
> pas un avis juridique** : chaque restaurant reste responsable de sa conformité et peut consulter la CNIL ou un
> conseil spécialisé.

## Ce qui est collecté

| Donnée                      | Exemple                         | Où                             |
| --------------------------- | ------------------------------- | ------------------------------ |
| Table concernée             | `T4`                            | `table_status`, `table_events` |
| État                        | libre / occupée                 | `table_status`, `table_events` |
| Nombre de personnes         | `2`                             | `table_status`, `table_events` |
| Horodatages                 | heure d'installation, de départ | `table_status`, `table_events` |
| Dernier signal de la caméra | `last_seen_at`                  | `cameras`                      |

Ces données ne permettent d'identifier personne : ce sont des **statistiques d'occupation anonymes**.

## Ce qui n'est jamais collecté

- **Aucune image ni vidéo** n'est enregistrée, sur disque ou ailleurs, ni envoyée hors de la machine du
  restaurant. Chaque image est analysée en mémoire puis remplacée par la suivante.
- **Aucune reconnaissance faciale**, aucune donnée biométrique, aucune identification ou ré-identification de
  personne. Le suivi (ByteTrack) n'attribue que des numéros temporaires, effacés en continu, jamais transmis.
- Aucun attribut physique (âge, sexe, vêtements…).
- L'outil de dessin des zones affiche une image du flux **sans l'enregistrer**.

## Traitement local

- La détection s'exécute **entièrement sur la machine du restaurant** (modèle téléchargé une seule fois). Les
  bibliothèques Hugging Face sont lancées avec la télémétrie désactivée (`HF_HUB_DISABLE_TELEMETRY=1`).
- L'aperçu vidéo `--show` est **désactivé par défaut** et ne s'affiche que sur l'écran de cette machine.
- Seuls les statuts ci-dessus sont envoyés au tableau de bord, via une connexion authentifiée par la clé de la
  caméra (https recommandé hors réseau local).

## Obligations du restaurant (points usuels)

Même sans enregistrement, filmer un lieu ouvert au public est encadré.

1. **Informer les clients** par un affichage visible à l'entrée et dans la salle : existence du dispositif,
   finalité (gestion de l'occupation des tables), absence d'enregistrement, responsable et contact pour exercer
   ses droits.
2. **Ne pas surveiller les employés** : la caméra ne doit pas filmer les postes de travail en continu (caisse,
   cuisine, bar) ni servir à contrôler l'activité du personnel. Cadrez uniquement les tables. Informez le
   personnel (et le CSE le cas échéant) avant la mise en service.
3. **Ne filmer que l'intérieur** de l'établissement, jamais la voie publique ni les locaux voisins.
4. **Inscrire le traitement au registre** des activités de traitement.
5. **Définir une durée de conservation** des événements (`table_events`) proportionnée (par exemple quelques mois
   pour des statistiques) et les purger au-delà (non automatisé à ce jour, voir
   [LIMITES-ET-EVOLUTIONS.md](./LIMITES-ET-EVOLUTIONS.md)).
6. **Évaluer la nécessité d'une analyse d'impact (AIPD)** selon l'ampleur du dispositif.
7. **Protéger l'accès** : seuls les membres du restaurant voient le plan de salle ; gardez la clé de la caméra
   secrète.

## Références CNIL

- Vidéosurveillance / vidéoprotection au travail :
  https://www.cnil.fr/fr/la-videosurveillance-videoprotection-au-travail
- Vidéoprotection, dispositions applicables :
  https://www.cnil.fr/fr/videoprotection-quelles-sont-les-dispositions-applicables
