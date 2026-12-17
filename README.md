# Koroba-Chat

Une application de messagerie temps réel construite avec Node.js et React.

## Fonctionnalités

- Inscription / connexion (JWT, mots de passe hashés avec bcrypt)
- Groupes de discussion et ajout de membres par pseudo exact
- Messages en temps réel (WebSocket), historique conservé en base
- Accès réservé aux membres : un utilisateur ne peut lire, écrire ni écouter que ses propres conversations

## Stack technique

### Backend (JavaScript)
| Librairie | Rôle |
|---|---|
| **express** | Serveur et gestion des routes GET/POST |
| **socket.io** | Temps réel (WebSocket) |
| **sqlite3** | Base de données |
| **jsonwebtoken** | Création et vérification des tokens JWT |
| **bcryptjs** | Hash des mots de passe |
| **cors** | Communication entre frontend et backend |
| **dotenv** | Variables d'environnement (`.env`) |

### Frontend (JavaScript)
| Librairie | Rôle |
|---|---|
| **react** | Composants UI réutilisables |
| **react-dom** | Affichage React dans le navigateur |
| **vite** | Serveur de développement (proxy `/api` et `/socket.io` vers le backend) |
| **socket.io-client** | Temps réel côté navigateur |
| **lucide-react** | Icônes |

## Installation

### Backend
```bash
cd backend
npm install
cp .env.example .env     # puis remplace JWT_SECRET par un secret aléatoire
npm start                # ou : npm run dev (redémarre à chaque modification)
```

Générer un secret :
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Ouvre ensuite http://localhost:5173 (le backend écoute sur http://localhost:3000).

### Tester avec plusieurs utilisateurs
Le token est stocké dans le `localStorage`, partagé entre les onglets d'un même navigateur.
Pour être connecté avec deux comptes en même temps : fenêtre privée, second navigateur ou second profil Chrome.
Pour tester depuis un téléphone sur le même Wi-Fi : `npm run dev -- --host`, puis ouvre l'adresse « Network » affichée.

### Tests backend
```bash
cd backend
npm test
```
Les tests lancent un vrai serveur sur un port et une base temporaires (ta base `database.db` n'est jamais touchée).

## Déploiement
Guide complet pour un serveur Ubuntu (Caddy + systemd + sauvegardes + accès à la base) : [docs/DEPLOY.md](docs/DEPLOY.md).

## Variables d'environnement (`backend/.env`)

| Variable | Obligatoire | Rôle |
|---|---|---|
| `JWT_SECRET` | oui | Secret de signature des tokens (le serveur refuse de démarrer sans) |
| `PORT` | non | Port du backend (3000 par défaut) |
| `DB_PATH` | non | Chemin de la base SQLite (`backend/database.db` par défaut) |
| `HOST`, `TRUST_PROXY`, `CORS_ORIGIN`, `ALLOW_REGISTRATION`, `*_RATE_MAX` | non | Production et anti-abus, voir `backend/.env.example` |

## API

Toutes les routes sauf `/auth/*` demandent `Authorization: Bearer <token>`.

| Route | Rôle |
|---|---|
| `POST /auth/register`, `POST /auth/login` | Création de compte / connexion |
| `GET /users?search=pseudo` | Trouve un utilisateur par pseudo exact |
| `GET /users/:id` | Profil (l'email n'est visible que par son propriétaire) |
| `PUT /users/:id` | Modifie son propre pseudo |
| `GET /conversations` | Mes conversations |
| `POST /conversations` | Crée un groupe (`name`, `members`) |
| `POST /conversations/:id/members` | Ajoute un membre (réservé aux membres du groupe) |
| `GET /messages/:conversationId` | Historique (réservé aux membres) |
| `POST /messages` | Envoie un message (même logique que le socket) |

### WebSocket (socket.io)
Connexion avec `auth: { token }`. Le serveur fait rejoindre automatiquement toutes les conversations de l'utilisateur.

| Événement | Sens | Rôle |
|---|---|---|
| `send_message` `{ conversationId, content }` | client → serveur | Envoie un message (callback d'acquittement `{ ok, error }`) |
| `new_message` | serveur → client | Nouveau message d'une conversation dont on est membre |
| `added_to_conversation` `{ conversationId }` | serveur → client | On vient d'être ajouté à une conversation |

## Structure du projet

```
Koroba-Chat/
├── backend/
│   ├── server.js          # Express + démarrage
│   ├── socket.js          # WebSocket
│   ├── database.js        # SQLite + création des tables
│   ├── auth/              # register/login, JWT, hash, middleware
│   ├── routes/            # users, conversations, messages
│   ├── middleware/        # limitation de débit
│   ├── services/          # logique partagée REST + socket (membership, messages, validation)
│   └── test/              # tests d'intégration
├── deploy/                # install.sh, update.sh, backup.sh, Caddyfile, service systemd
├── docs/DEPLOY.md
└── frontend/
    └── src/
        ├── App.jsx        # session, socket partagé, fetch authentifié
        ├── components/    # Login, Register, Sidebar, Chat, Message
        └── api/
```

## Structure db

![alt text](tmp/image.png)
