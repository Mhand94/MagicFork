# Agent vocal

Un agent répond au téléphone à la place de l'équipe : il prend, retrouve et annule les réservations,
**retranscrit chaque appel par écrit**, et une vraie personne peut **reprendre l'appel** à tout moment.

Adapté du projet open source [AIVA](https://github.com/7XLabs/Aiva) (licence MIT), branché sur la base de
l'application (tables, réservations).

## Comment ça marche

```mermaid
flowchart LR
  C["📞 Client"] --> T["Twilio<br/>numéro du restaurant"]
  T -- "ce que dit le client (texte)" --> W["apps/web<br/>/api/voice/*"]
  W -- "réponse à dire" --> T
  W --> A["Agent (Claude)<br/>+ outils de réservation"]
  A --> DB[("PostgreSQL<br/>reservations · calls")]
  DB --> UI["Tableau de bord<br/>Agent vocal · Réservations · plan de salle"]
  UI -- "Reprendre l'appel" --> W
  W -- "transfert" --> E["📱 Équipe"]
```

1. Twilio décroche, transforme la voix du client en texte et l'envoie à l'application.
2. L'agent répond en s'aidant de ses outils : vérifier une disponibilité, réserver, retrouver, annuler.
3. Twilio lit la réponse à voix haute, puis écoute de nouveau.
4. Chaque réplique est écrite dans le journal de l'appel, visible en direct dans **Agent vocal**.

## Mise en service

Ces étapes demandent vos comptes : elles ne peuvent pas être faites à votre place.

1. **Clé Anthropic** — créez une clé sur <https://platform.claude.com> et ajoutez-la dans `apps/web/.env.local` :
   `ANTHROPIC_API_KEY=…`
2. **Compte Twilio** — créez un compte sur <https://www.twilio.com>, achetez un numéro avec la voix, puis
   ajoutez dans `apps/web/.env.local` l'identifiant du compte et son jeton (page d'accueil de la console) :
   `TWILIO_ACCOUNT_SID=…` et `TWILIO_AUTH_TOKEN=…`
3. **Adresse publique** — Twilio doit pouvoir joindre l'application. En production, c'est son adresse
   `https://…`. En développement, ouvrez un tunnel vers le port 3000 (par exemple
   `cloudflared tunnel --url http://localhost:3000`) et reportez l'adresse obtenue :
   `PUBLIC_APP_URL=https://…` (sans barre oblique finale).
4. **Webhooks du numéro** — dans la console Twilio, sur votre numéro, rubrique « Voice » :
   - « A call comes in » : `{PUBLIC_APP_URL}/api/voice/incoming`, méthode `POST` ;
   - « Call status changes » : `{PUBLIC_APP_URL}/api/voice/status`, méthode `POST`.
5. **Redémarrez** l'application (`pnpm dev`), puis ouvrez **Agent vocal** : les étapes faites y sont cochées.
6. **Numéros** — dans **Agent vocal → Numéros**, indiquez le numéro de l'équipe (celui qui sonne quand un
   appel est repris) et, si vous avez plusieurs restaurants, le numéro Twilio de celui-ci.

Appelez ensuite le numéro : l'appel apparaît dans **Agent vocal**, la réservation dans **Réservations** et
sur le plan de salle (table « Réservée »).

## Reprendre un appel

Dans **Agent vocal**, choisissez l'appel en cours et cliquez sur **Reprendre l'appel** : le numéro de
l'équipe sonne et la personne est mise en relation. Avec `TWILIO_ACCOUNT_SID` renseigné, le transfert est
immédiat ; sinon l'agent passe la main dès que la personne a fini sa phrase.

L'agent transfère aussi de lui-même quand on lui demande une personne, quand la demande dépasse ce qu'il
sait faire, ou pour une tablée au-delà de la limite.

## Ce que l'agent sait

Les horaires, la durée d'une réservation et la taille maximale d'une tablée sont pour l'instant des
valeurs par défaut (service de 12 h à 14 h 30 et de 19 h à 22 h 30, tous les jours ; 105 minutes par
table ; 12 personnes). Elles se changent dans la colonne `agent_settings` de la table `restaurants`.

L'agent attribue la plus petite table libre qui convient, et ne peut pas réserver deux fois la même.

## Données personnelles

Le journal garde le numéro de l'appelant et le texte de la conversation (table `calls`), et chaque
réservation le nom et le numéro du client (table `reservations`). Aucun son n'est enregistré : seul le
texte reconnu par Twilio est conservé. La conversation entre le client et l'équipe, après une reprise,
n'est pas retranscrite. L'agent se présente comme un assistant vocal dès qu'il décroche.

## Limites

- Le délai de réponse dépend du modèle : comptez deux à quatre secondes par réplique. La variable
  `AGENT_MODEL` permet d'en choisir un plus rapide.
- La reconnaissance vocale de Twilio se trompe parfois sur les noms propres : l'agent les fait confirmer.
- Chaque appel a un coût (minutes Twilio, usage de l'API Anthropic).
