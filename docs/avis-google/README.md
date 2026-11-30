# Avis Google : être prévenu quand un avis arrive

Magic Fork relit les avis Google du restaurant et ouvre le volet de notifications (avec un son) quand
un nouvel avis est publié. La note moyenne et les derniers avis s'affichent dans **Rapports → Avis Google**.

## Ce qu'il faut

1. **Une clé d'API Google.** Dans [Google Cloud](https://console.cloud.google.com/), créez un projet,
   activez l'API « Places API (New) », puis créez une clé d'API. Restreignez-la à cette seule API.
2. **L'identifiant du lieu (« Place ID »)** de votre établissement : cherchez-le avec l'outil
   [Place ID Finder](https://developers.google.com/maps/documentation/places/web-service/place-id) de Google.
3. Dans `apps/web/.env.local`, ajoutez :

   ```
   GOOGLE_PLACES_API_KEY=votre-clé
   GOOGLE_PLACE_ID=identifiant-du-lieu
   ```

4. Redémarrez l'application.

## Comment ça marche

- Tant qu'un tableau de bord est ouvert, les avis sont relus **au plus une fois toutes les 15 minutes**.
  Un nouvel avis est donc signalé dans le quart d'heure, pas à la seconde.
- La première lecture enregistre les avis existants sans les annoncer.
- Les avis sont recopiés dans la base (tables `reviews` et `review_sources`).

## Limites à connaître

- **Google ne transmet que cinq avis**, ceux qu'il juge « les plus pertinents », pas les plus récents.
  Un avis tout neuf n'est donc pas toujours dans la liste. Pour ne pas le rater, Magic Fork surveille
  aussi le **nombre total d'avis** : s'il augmente, la notification part quand même, sans le texte.
- **Chaque lecture est facturée par Google** (tarif « Place Details », avec le champ des avis). À une
  lecture toutes les 15 minutes, cela fait au plus 96 lectures par jour d'ouverture du tableau de bord.
  Vérifiez le tarif et votre quota gratuit dans Google Cloud.
- Pour recevoir **tous** les avis, à la seconde, et pouvoir y répondre, il faut l'API « Google Business
  Profile », réservée au propriétaire de la fiche et soumise à une demande d'accès auprès de Google.
  Ce n'est pas branché.
- Personne n'a d'avis à afficher tant que les deux variables ne sont pas renseignées : le bloc indique
  « Pas encore branché ».
