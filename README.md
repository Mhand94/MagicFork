# Magic Fork

Plateforme SaaS pour restaurants. Monorepo Turborepo + pnpm.

| Dossier                      | Rôle                                                                           |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `apps/web`                   | Next.js 16 (App Router) : authentification et tableau de bord                  |
| `apps/vision`                | Service Python du module « Vision des tables » (détection des tables occupées) |
| `packages/eslint-config`     | Configuration ESLint partagée                                                  |
| `packages/typescript-config` | Configuration TypeScript partagée                                              |

Versions exactes : voir [`VERSIONS.md`](./VERSIONS.md).

## Stack

- **Next.js 16.4** (Turbopack, Cache Components, `proxy.ts`), **React 19.3**, **TypeScript 7** (mode strict)
- **Tailwind CSS v4** (configuration en CSS) + **shadcn/ui** (base Base UI) avec le thème **Wedges**
- **PostgreSQL 19** en local (Docker) + **Drizzle ORM** (migrations SQL versionnées)
- **Better Auth** : e-mail + mot de passe, confirmation d'adresse, réinitialisation
- **React Hook Form + Zod** (validation client ET serveur), **Zustand** (état du plan de salle)
- **Motion** (animations, respecte « réduire les animations ») + **Phosphor** (icônes, import `@phosphor-icons/react/ssr`)
- **Mailpit** : boîte mail locale qui capture tous les e-mails envoyés en développement

## Prérequis

- Node.js 26 LTS, pnpm via corepack (`npm i -g corepack@latest && corepack enable pnpm`)
- Docker Desktop (démarré)
- uv (pour `apps/vision`)

## Démarrage

```bash
pnpm install

# 1. Variables d'environnement
cp .env.example .env                        # identifiants PostgreSQL (Docker)
cp apps/web/.env.example apps/web/.env.local
#    → mettre le même mot de passe PostgreSQL dans DATABASE_URL
#    → générer BETTER_AUTH_SECRET :
#      node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 2. Base de données et boîte mail locale
pnpm db:up          # PostgreSQL 19 (127.0.0.1:5432) + Mailpit (http://localhost:8025)
pnpm db:migrate     # crée les tables d'authentification

# 3. Application
pnpm dev            # http://localhost:3000
```

## Scripts

| Commande                            | Rôle                                                                 |
| ----------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev` / `pnpm build`           | Développement / build de production                                  |
| `pnpm lint` / `pnpm typecheck`      | ESLint / vérification TypeScript                                     |
| `pnpm format` / `pnpm format:check` | Prettier (avec tri des classes Tailwind)                             |
| `pnpm db:up` / `pnpm db:down`       | Démarre / arrête PostgreSQL et Mailpit                               |
| `pnpm db:generate`                  | Génère une migration SQL après une modification du schéma Drizzle    |
| `pnpm db:migrate`                   | Applique les migrations                                              |
| `pnpm db:studio`                    | Explorateur de base Drizzle Studio                                   |
| `pnpm db:seed`                      | Crée le « Restaurant Démo » (6 tables, 1 caméra + sa clé)            |
| `pnpm db:attach-user <email>`       | Rattache un compte au restaurant de démo (rôle propriétaire)         |
| `pnpm db:create-admin`              | Compte de développement confirmé (`admin@admin.test` / `adminadmin`) |
| `pnpm demo:salle`                   | Simulateur de service pour présenter le plan de salle sans caméra    |
| `pnpm --filter web auth:generate`   | Régénère le schéma des tables Better Auth                            |

## Authentification

| Route                                 | Rôle                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `/login`, `/signup`                   | Connexion / inscription (e-mail + mot de passe, 8 caractères minimum)              |
| `/forgot-password`, `/reset-password` | Demande puis saisie d'un nouveau mot de passe                                      |
| `/auth/confirm`                       | Lien de confirmation reçu par e-mail : vérifie l'adresse et connecte l'utilisateur |
| `/dashboard`                          | Page protégée « Hello World 👋 »                                                   |
| `/dashboard/salle`                    | Plan de salle en temps réel (module Vision des tables)                             |
| `/`                                   | Redirige vers `/dashboard` ou `/login`                                             |

### Sécurité en place

- Session vérifiée **en base** dans chaque page protégée et chaque action (`src/lib/session.ts`) ; le proxy ne fait qu'une redirection rapide.
- Formulaires en **Server Actions** validées par Zod côté serveur (mêmes schémas que côté client).
- **Aucune énumération de comptes** : mêmes messages et mêmes temps de réponse que l'adresse existe ou non (e-mails envoyés après la réponse). Le titulaire d'un compte existant est prévenu si quelqu'un tente de s'inscrire avec son adresse.
- **Rate limiting** stocké dans PostgreSQL : sur `/api/auth/*` (Better Auth) et sur les Server Actions (`src/lib/rate-limit.ts`), par IP et par e-mail (haché).
- Mots de passe hachés (scrypt), sessions révoquées après une réinitialisation, liens à usage unique valables 1 h.
- Protection CSRF (vérification d'origine), cookies `HttpOnly` / `SameSite=Lax` (`Secure` en production).
- En-têtes : CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (en https).
- Variables d'environnement validées au démarrage (`src/lib/env.ts`), aucun secret exposé au navigateur.
- PostgreSQL et Mailpit n'écoutent que sur `127.0.0.1`.

### Tester le parcours complet

1. `/signup` → créer un compte.
2. Ouvrir http://localhost:8025 → e-mail « Confirmez votre adresse e-mail » → cliquer le bouton.
3. Redirection automatique vers `/dashboard` : « Hello World 👋 » + votre e-mail.
4. « Se déconnecter » → retour sur `/login`.
5. Ouvrir `/dashboard` → redirection vers `/login`.

## Module Vision des tables

Une caméra filme la salle, le service Python `apps/vision` (RF-DETR + ByteTrack) détecte les tables occupées et
alerte en temps réel le gérant sur `/dashboard/salle` (PostgreSQL `LISTEN/NOTIFY` → Server-Sent Events). Aucune
image ne quitte la machine du restaurant.

```bash
pnpm db:seed && pnpm db:attach-user vous@exemple.fr
cd apps/vision && uv sync && cp .env.example .env   # puis VISION_CAMERA_KEY=…
uv run python -m vision --zones config/zones.example.json --dry-run --show
```

Documentation complète : [`docs/vision/`](./docs/vision/README.md) (installation, fonctionnement, réglages,
dépannage, RGPD, licences).

## Production (plus tard)

- `BETTER_AUTH_URL` en `https://…`, `SMTP_*` d'un vrai fournisseur (port 465 avec `SMTP_SECURE=true`, ou 587 avec STARTTLS).
- Derrière un reverse proxy : vérifier que l'en-tête `x-forwarded-for` est réécrit par le proxy (utilisé pour le rate limiting).
