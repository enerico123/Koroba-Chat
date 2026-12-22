# CI/CD : déploiement automatique

```
Pull Request  ──► CI : tests backend + build frontend (+ audit des dépendances, informatif)
merge sur main ─► CI ──► déploiement SSH ──► deploy/update.sh sur le serveur ──► vérification https
```

- `.github/workflows/ci.yml` : tourne sur chaque PR et chaque push sur `main`.
- `.github/workflows/deploy.yml` : à chaque push sur `main`, relance la CI puis déploie. Si un test échoue, **rien n'est déployé**.
  Un seul déploiement à la fois. Lançable aussi à la main (onglet Actions → Deploy → Run workflow).
- Le serveur sauvegarde la base avant chaque mise à jour (`update.sh`), les migrations s'appliquent au démarrage.

## Mise en place (une seule fois)

### 1. Créer une clé SSH dédiée au déploiement (sur ton PC)
```bash
ssh-keygen -t ed25519 -N "" -C koroba-chat-ci -f koroba_ci_key
```
Ça crée `koroba_ci_key` (privée, ne la partage jamais) et `koroba_ci_key.pub` (publique).

### 2. Autoriser la clé sur le serveur
Connecte-toi au serveur comme d'habitude, puis :
```bash
cd /opt/koroba-chat && sudo -u koroba git pull   # récupère deploy/ci-authorize.sh (après merge de cette branche)
bash /opt/koroba-chat/deploy/ci-authorize.sh "$(cat koroba_ci_key.pub)"   # colle ici le contenu de la clé publique
```
La clé est **verrouillée** : elle ne peut lancer que `update.sh main`. Même volée, elle ne donne pas de shell.

Récupère aussi l'empreinte du serveur : `ssh-keyscan -t ed25519 koroba-chat.duckdns.org` (sur ton PC).

### 3. Renseigner GitHub (Settings → Secrets and variables → Actions)
Onglet **Secrets** :

| Secret | Valeur |
|---|---|
| `DEPLOY_HOST` | `koroba-chat.duckdns.org` |
| `DEPLOY_USER` | `ubuntu` |
| `DEPLOY_SSH_KEY` | contenu **complet** de `koroba_ci_key` (privée) |
| `DEPLOY_HOST_KEY` | la ligne renvoyée par `ssh-keyscan` (empreinte du serveur) |

Onglet **Variables** : `APP_URL` = `https://koroba-chat.duckdns.org`

### 4. Protéger `main` (recommandé)
Settings → Branches → règle sur `main` : « Require status checks to pass » avec `Backend (tests)` et `Frontend (build)`.
Settings → Environments → `production` : tu peux y exiger une validation manuelle avant chaque déploiement.

## Si un déploiement échoue
- Les logs sont dans l'onglet Actions. Côté serveur : `journalctl -u koroba-chat -n 50`.
- Retour arrière : `git revert` du commit fautif sur `main` (le pipeline redéploie), ou sur le serveur
  `sudo bash /opt/koroba-chat/deploy/update.sh` après avoir corrigé. La base est sauvegardée avant chaque mise à jour
  (voir `docs/DEPLOY.md`).
