# Koroba-Chat

Messagerie instantanée entre amis : Node.js / Express / SQLite / socket.io côté serveur, React / Vite côté navigateur.
Elle s'utilise dans le navigateur **et s'installe sur l'écran d'accueil du téléphone** (PWA, notifications comprises).

## Fonctionnalités

**Discussions**
- Messages privés (1 à 1) et groupes (admins, ajout / retrait de membres, messages système « X a ajouté Y »)
- Temps réel (WebSocket) : messages, « est en train d'écrire… », en ligne / hors ligne, dernière connexion
- Répondre à un message, modifier, supprimer, réactions emoji (double clic / double appui = ❤️)
- Messages non lus (compteur, séparateur « Nouveaux messages », pastille sur l'icône), historique par pages, recherche
- **Envoi fiable** : un message s'affiche tout de suite, attend si le réseau coupe et repart seul, sans doublon
- **Photos** : réduites sur le téléphone avant l'envoi, avec texte facultatif, agrandissement en plein écran. Espace limité à 5 Go : les plus anciennes deviennent « indisponibles » (les messages restent)

**Compte**
- Inscription / connexion (mot de passe bcrypt) ou **Connexion avec Google** ([docs/GOOGLE.md](docs/GOOGLE.md))
- **Messages vocaux** : bouton micro, 5 minutes max, forme du son, vitesse ×1,5 et ×2. Même espace que les photos
- **GIFs** (GIPHY) : bouton « + » → GIF, tendances et recherche, envoi en un appui (à activer avec une clé gratuite, voir [docs/GIPHY.md](docs/GIPHY.md))
- Photo de profil (à recadrer : déplacer, zoomer, pivoter), changement de pseudo (15 caractères max) et de mot de passe (les autres appareils sont déconnectés)
- **Signaler et bloquer** : menu d'un message → « Signaler » (l'administrateur reçoit un mail) ou « Bloquer » (ses messages sont masqués, plus de messages privés ni de notifications) ; liste des personnes bloquées dans Mon profil ([docs/ADMIN.md](docs/ADMIN.md) pour traiter les signalements)
- **Suppression de compte** (Mon profil, tout en bas) : messages et photos effacés, groupes quittés, pseudo et email libérés
- **Mot de passe oublié** : lien par email (valable 30 min, une seule fois) et **confirmation d'email** à l'inscription ([docs/EMAIL.md](docs/EMAIL.md)) ; en secours, réinitialisation depuis le serveur ([docs/ADMIN.md](docs/ADMIN.md))
- Thème clair / sombre / automatique

**Mobile** ([docs/MOBILE.md](docs/MOBILE.md))
- Interface pensée pour le téléphone : un écran à la fois, appui long sur un message, clavier géré, zones tactiles de 44 px
- Installable sur l'écran d'accueil (bandeau d'installation), **notifications push** même appli fermée

**Sécurité**
- Accès réservé aux membres : on ne lit, n'écrit ni n'écoute que ses propres conversations
- Sessions révocables, anti brute-force (connexion, inscription, mot de passe, API), en-têtes de sécurité, CORS fermé, tests automatiques

## Stack technique

| Backend | Rôle |
|---|---|
| express 5, socket.io | API REST et temps réel |
| sqlite3 | Base de données (migrations dans `backend/migrations/`) |
| jsonwebtoken, bcryptjs | Sessions et mots de passe |
| web-push | Notifications push (clés VAPID créées au premier démarrage) |
| google-auth-library | Vérification des jetons Google |
| helmet, express-rate-limit | En-têtes de sécurité, limitation de débit |

| Frontend | Rôle |
|---|---|
| react 19, vite 7 | Interface et serveur de développement (proxy `/api` et `/socket.io`) |
| socket.io-client | Temps réel |
| lucide-react | Icônes |

## Développer en local

```bash
# Backend
cd backend
npm install
cp .env.example .env     # puis remplace JWT_SECRET par un secret aléatoire
npm run dev              # http://localhost:3000 (redémarre à chaque modification)

# Frontend (autre terminal)
cd frontend
npm install
npm run dev              # http://localhost:5173
```

Générer un secret : `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

- **Deux comptes en même temps** : le jeton est dans le `localStorage`, partagé entre les onglets. Utilise une fenêtre privée, un autre navigateur ou un autre profil Chrome.
- **Depuis un téléphone sur le même Wi-Fi** : `npm run dev -- --host`, puis l'adresse « Network » affichée. (Les notifications et l'installation exigent HTTPS : elles ne marchent qu'en production.)
- **Tests** : `cd backend && npm test`. Ils lancent un vrai serveur sur un port et une base temporaires ; ta base n'est jamais touchée.
- **Icônes de l'appli** : `node frontend/scripts/make-icons.cjs` les régénère.

## Mise en ligne

| Besoin | Guide |
|---|---|
| Installer sur un serveur Ubuntu (Caddy + systemd + sauvegardes) | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Déploiement automatique à chaque fusion sur `main` (GitHub Actions) | [docs/CICD.md](docs/CICD.md) |
| Activer la connexion Google | [docs/GOOGLE.md](docs/GOOGLE.md) |
| Mot de passe oublié, liste des comptes | [docs/ADMIN.md](docs/ADMIN.md) |
| Installer sur téléphone, notifications, version iOS native | [docs/MOBILE.md](docs/MOBILE.md) |

## Variables d'environnement (`backend/.env`)

| Variable | Obligatoire | Rôle |
|---|---|---|
| `JWT_SECRET` | oui | Secret de signature des sessions (le serveur refuse de démarrer sans) |
| `GOOGLE_CLIENT_ID` | non | Active « Continuer avec Google » |
| `APP_URL`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | non | Active les emails (mot de passe oublié, confirmation) : [docs/EMAIL.md](docs/EMAIL.md) |
| `ALLOW_REGISTRATION` | non | `false` ferme les inscriptions (Google compris) |
| `GIPHY_API_KEY` | non | Active les GIFs ([docs/GIPHY.md](docs/GIPHY.md)) |
| `ATTACHMENTS_MAX_MB` | non | Place maximale des photos et vocaux (5120 = 5 Go par défaut) |
| `PORT`, `HOST`, `DB_PATH`, `TRUST_PROXY`, `CORS_ORIGIN` | non | Réglages de production |
| `VAPID_SUBJECT`, `SESSION_CHECK_MS`, `*_RATE_MAX` | non | Notifications, vérification des sessions, limites anti-abus |

Détail et valeurs par défaut : `backend/.env.example`.

## API

Toutes les routes sauf `/auth/*` demandent `Authorization: Bearer <jeton>`. Les erreurs sont toujours `{ "error": "…" }`.

| Route | Rôle |
|---|---|
| `POST /auth/register`, `POST /auth/login` | Création de compte / connexion |
| `GET /auth/config`, `POST /auth/google`, `POST /auth/google/redirect` | Connexion avec Google |
| `POST /auth/forgot`, `POST /auth/reset`, `POST /auth/verify`, `POST /auth/resend-verification` | Mot de passe oublié, nouveau mot de passe, confirmation d'email |
| `GET /users/search?q=`, `GET /users/contacts`, `GET /users/:id` | Trouver quelqu'un (3 lettres min.), mes contacts, un profil |
| `PUT /users/:id`, `POST /users/me/password`, `POST /users/me/delete` | Changer son pseudo / son mot de passe, supprimer son compte |
| `PUT /users/me/avatar`, `DELETE /users/me/avatar`, `GET /users/:id/avatar` | Photo de profil (JPEG ≤ 100 Ko) |
| `GET /conversations`, `POST /conversations`, `POST /conversations/:id/read` | Mes conversations, création (groupe ou privée), marquer comme lu |
| `GET/POST/DELETE /conversations/:id/members…` | Membres, admins, quitter |
| `GET /messages/:conversationId?limit&before\|after\|around` | Historique paginé |
| `POST /messages`, `PATCH /messages/:id`, `DELETE /messages/:id`, `POST /messages/:id/reactions` | Envoyer (`clientId` = sans doublon), modifier, supprimer, réagir |
| `GET /search?q=` | Recherche dans mes messages |
| `GET /legal/confidentialite`, `GET /legal/support` | Pages publiques (contact : `SUPPORT_EMAIL`) |
| `GET /blocks`, `PUT /blocks/:userId`, `DELETE /blocks/:userId`, `POST /reports` | Personnes bloquées ; signaler un message |
| `POST /attachments?conversationId=` (corps JPEG), `GET /attachments/:id` | Envoyer une photo (puis `attachmentId` dans le message) / la lire (membres seulement, 410 si supprimée) |
| `POST /attachments/voice?conversationId=&duration=&peaks=` (corps audio) | Envoyer un vocal (puis `attachmentId` dans le message, sans texte) |
| `GET /gifs/config` | Clé GIPHY (null si désactivé) ; un GIF s'envoie avec `gif: { id, url, mp4?, width, height }` dans le message |
| `GET /push/key`, `POST /push/subscribe`, `POST /push/unsubscribe`, `POST /push/test` | Notifications push |

### WebSocket (socket.io)
Connexion avec `auth: { token }`. Le serveur fait rejoindre toutes les conversations de l'utilisateur.

| Événement | Sens | Rôle |
|---|---|---|
| `send_message` `{ conversationId, content, replyTo?, clientId? }` | client → serveur | Envoie un message (acquittement `{ ok, message \| error }`) |
| `typing` `{ conversationId, isTyping }`, `visibility` `true\|false` | client → serveur | « écrit… » ; appli visible ou non (pas de push si visible) |
| `new_message`, `message_updated`, `message_deleted`, `reaction_updated` | serveur → client | Vie d'une conversation |
| `presence`, `presence_snapshot`, `typing` | serveur → client | En ligne / hors ligne, « écrit… » |
| `added_to_conversation`, `removed_from_conversation`, `conversation_updated`, `conversation_read` | serveur → client | Liste des conversations |
| `avatar_updated`, `profile_updated` | serveur → client | Photo ou pseudo changé |

## Structure du projet

```
Koroba-Chat/
├── backend/
│   ├── server.js, socket.js, database.js
│   ├── auth/          # connexion, Google, jetons, identification (sessions révocables)
│   ├── routes/        # users, conversations, members, messages, search, push
│   ├── services/      # logique partagée REST + socket (messages, push, avatars, présence…)
│   ├── middleware/    # limitation de débit
│   ├── attachments/   # photos des discussions (créé au démarrage, à côté de la base, hors dépôt)
│   ├── migrations/    # schéma de la base, appliqué au démarrage
│   ├── scripts/       # admin.js (mot de passe oublié)
│   └── test/          # tests d'intégration
├── frontend/
│   ├── public/        # manifeste PWA, service worker (notifications), icônes
│   └── src/           # components, hooks, state (contexte), lib, styles
├── deploy/            # install.sh, update.sh, backup.sh, koroba-admin, Caddyfile, service systemd
├── .github/workflows/ # CI (tests, build) et déploiement automatique
└── docs/
```

## Structure de la base

![alt text](tmp/image.png)

> Ce schéma date d'avant les dernières fonctions (réactions, notifications, photos, Google). Le schéma exact est dans `backend/database.js` et `backend/migrations/`.
