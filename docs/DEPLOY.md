# Déployer Koroba-Chat sur un serveur Ubuntu (Oracle Cloud ou autre)

Architecture :

```
Internet ──► Caddy (ports 80/443, HTTPS auto)
               ├─ /api/*, /socket.io/*  ──►  backend Node (127.0.0.1:3000, service systemd "koroba-chat")
               └─ le reste              ──►  frontend compilé (frontend/dist)
Base SQLite : /var/lib/koroba-chat/database.db   (sauvegardée chaque nuit)
```

Le backend n'écoute que sur `127.0.0.1` : seul Caddy est exposé. Ça cohabite sans problème avec ton serveur Minecraft
(ports différents) et ton bot, tant que les ports **80 et 443** ne sont pas déjà pris (le script le vérifie).

## 1. Avant de commencer

1. **Oracle Cloud → ouvrir les ports 80 et 443** (sinon rien ne passera, c'est le piège n°1) :
   Console Oracle → *Compute → Instances → ton instance → Subnet → Security List → Add Ingress Rules* :
   Source CIDR `0.0.0.0/0`, protocole TCP, port de destination `80`, puis une 2ᵉ règle pour `443`.
2. **(Recommandé) Un nom de domaine** pour avoir le HTTPS : sans lui, le mot de passe et le token circulent en clair.
   Gratuit : [duckdns.org](https://www.duckdns.org) → crée un sous-domaine qui pointe vers l'IP publique de ton serveur.
3. Connecte-toi en SSH au serveur.

## 2. Installation (une seule commande)

```bash
sudo git clone https://github.com/enerico123/Koroba-Chat.git /opt/koroba-chat
sudo bash /opt/koroba-chat/deploy/install.sh mon-site.duckdns.org     # avec domaine → HTTPS
# ou, sans domaine :
sudo bash /opt/koroba-chat/deploy/install.sh                          # HTTP sur l'IP
```

Le script installe Node 22, Caddy et sqlite3, crée l'utilisateur système `koroba`, génère un `JWT_SECRET` aléatoire,
compile le frontend, démarre le backend (systemd), configure Caddy, ouvre les ports 80/443 dans `iptables`
et programme une sauvegarde quotidienne. Il est relançable sans danger.

Puis ouvre `https://mon-site.duckdns.org`.

> Le script suppose la branche par défaut du dépôt (`main`). Tant que tes corrections ne sont pas fusionnées dans `main`,
> récupère la bonne branche : `sudo -u koroba git -C /opt/koroba-chat checkout <branche>` avant de lancer `install.sh`,
> ou fusionne la PR d'abord.

## 3. Mettre à jour

**Automatiquement** : chaque fusion dans `main` déploie toute seule (GitHub Actions, voir [CICD.md](CICD.md)).

À la main :
```bash
sudo bash /opt/koroba-chat/deploy/update.sh          # branche main
sudo bash /opt/koroba-chat/deploy/update.sh dev      # ou une autre branche
```
Sauvegarde la base, récupère le code, **se relance avec la version à jour du script**, reconstruit, met à jour les outils
(`koroba-backup`, `koroba-admin`) et la config Caddy (après validation), puis redémarre. La base et le `.env` ne sont jamais touchés.
Les migrations de la base s'appliquent au démarrage du service.

## 4. Configuration

Fichier `/opt/koroba-chat/backend/.env` (puis `sudo systemctl restart koroba-chat`) — variables disponibles dans `backend/.env.example` :

| Variable | Rôle |
|---|---|
| `JWT_SECRET` | Secret des tokens (généré à l'installation). **Ne le change pas** sans accepter que tout le monde soit déconnecté. |
| `ALLOW_REGISTRATION=false` | Ferme les inscriptions, y compris la création de compte par Google (utile une fois que tes amis ont leur compte) |
| `GOOGLE_CLIENT_ID` | Active la connexion Google ([GOOGLE.md](GOOGLE.md)) |
| `APP_URL`, `SMTP_*`, `MAIL_FROM` | Emails : mot de passe oublié et confirmation ([EMAIL.md](EMAIL.md)) |
| `ATTACHMENTS_MAX_MB` | Place maximale des photos des discussions (5120 = 5 Go par défaut) |
| `LOGIN_RATE_MAX`, `REGISTER_RATE_MAX`, `API_RATE_MAX` | Limites anti-abus par IP |
| `CORS_ORIGIN` | Inutile tant que tout passe par le même domaine |

## 5. Accéder à la base de données

La base est **un seul fichier SQLite** : `/var/lib/koroba-chat/database.db` (en local sur ton PC : `backend/database.db`).

Sur le serveur :
```bash
sudo -u koroba sqlite3 /var/lib/koroba-chat/database.db
```
Quelques requêtes utiles (termine-les par `;`, quitte avec `.quit`) :
```sql
.tables
.headers on
.mode column
SELECT id, username, email, created_at FROM users;
SELECT c.id, c.name, COUNT(m.user_id) AS membres
  FROM conversations c LEFT JOIN conversation_members m ON m.conversation_id = c.id GROUP BY c.id;
SELECT m.id, u.username, m.content, m.created_at FROM messages m JOIN users u ON u.id = m.sender_id ORDER BY m.id DESC LIMIT 20;
DELETE FROM users WHERE username = 'test1';   -- ⚠️ pense à faire une sauvegarde avant
```
Les mots de passe sont hashés (bcrypt) : on ne peut pas les lire, c'est normal.

Avec une interface graphique : télécharge le fichier (`scp ubuntu@IP:/var/backups/koroba-chat/...`, voir sauvegardes ci-dessous)
et ouvre-le avec [DB Browser for SQLite](https://sqlitebrowser.org) ou l'extension VS Code *SQLite Viewer*.
Évite de modifier la vraie base à distance pendant que le serveur tourne ; travaille sur une copie.

## 6. Sauvegardes

- Automatique chaque nuit à 04:17 : `/var/backups/koroba-chat/database-AAAAMMJJ-HHMMSS.db.gz` (14 conservées).
- Manuelle : `sudo koroba-backup`
- Restaurer :
  ```bash
  sudo systemctl stop koroba-chat
  gunzip -c /var/backups/koroba-chat/database-XXXX.db.gz | sudo -u koroba tee /var/lib/koroba-chat/database.db > /dev/null
  sudo systemctl start koroba-chat
  ```
- La base contient : comptes, messages, **photos de profil et de groupe** et clés des notifications. Une restauration remet tout en place.
- Les **photos des discussions** ne sont PAS dans ces sauvegardes (elles feraient grossir 14 copies chaque nuit) : elles sont dans `/var/lib/koroba-chat/attachments/`. Si le serveur est perdu, les messages reviennent mais les photos non. Place utilisée : `sudo koroba-admin storage`.
- Pense à copier de temps en temps ces sauvegardes **hors du serveur** (si l'instance est supprimée, elles partent avec) :
  `scp ubuntu@IP:/var/backups/koroba-chat/database-XXXX.db.gz .`

## 7. Administration

`sudo koroba-admin list` et `sudo koroba-admin reset-password <pseudo>` (mot de passe oublié) : voir [ADMIN.md](ADMIN.md).

## 8. Dépannage

| Besoin | Commande |
|---|---|
| Logs du backend | `journalctl -u koroba-chat -f` |
| Logs de Caddy | `journalctl -u caddy -f` |
| État des services | `systemctl status koroba-chat caddy` |
| Redémarrer | `sudo systemctl restart koroba-chat` |
| Le site ne s'ouvre pas de l'extérieur | Ports 80/443 ouverts dans la **Security List Oracle** ? `curl -I http://127.0.0.1` marche en local ? |
| Pas de HTTPS | Le domaine pointe-t-il bien vers l'IP du serveur ? (`journalctl -u caddy` indique l'erreur) |
| Port 80/443 déjà utilisé | `sudo ss -ltnp 'sport = :80'` pour voir par qui |
| « JWT_SECRET manquant » | `backend/.env` absent ou vide |

## 9. Ce qui est en place côté sécurité

- Backend non exposé directement (127.0.0.1), HTTPS automatique avec un domaine, en-têtes de sécurité (helmet + Caddy)
- CORS fermé par défaut (même origine), corps de requête limité
- Anti brute-force : 10 connexions échouées / 15 min / IP ; 10 inscriptions / h / IP ; 300 requêtes / min / IP ; 20 messages / 10 s par connexion
- Service exécuté par un utilisateur dédié, sans shell, avec écriture limitée au dossier de la base
- Mots de passe hashés (bcrypt), accès aux conversations réservé aux membres
- Sessions révocables : changer de mot de passe ou le faire réinitialiser déconnecte tous les appareils
- Photos de profil : JPEG vérifié (signature) et servi uniquement aux utilisateurs connectés ; connexion Google : jeton vérifié côté serveur, email vérifié exigé
