#!/usr/bin/env bash
# Mise à jour : récupère le code, reconstruit, redémarre. La base et le .env ne sont jamais touchés.
#   sudo bash /opt/koroba-chat/deploy/update.sh [branche]      (par défaut : main)
set -euo pipefail

APP_DIR=/opt/koroba-chat
APP_USER=koroba
BRANCH="${1:-main}"

[ "$(id -u)" -eq 0 ] || { echo "Lance ce script avec sudo." >&2; exit 1; }
cd "$APP_DIR"

echo "==> Sauvegarde de la base avant mise à jour"
/usr/local/bin/koroba-backup || echo "!! sauvegarde impossible (première installation ?)"

echo "==> Récupération du code ($BRANCH)"
sudo -u "$APP_USER" git fetch origin
sudo -u "$APP_USER" git checkout "$BRANCH"
sudo -u "$APP_USER" git pull --ff-only origin "$BRANCH"

echo "==> Dépendances + build"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/backend' && npm ci --omit=dev --no-audit --no-fund"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/frontend' && npm ci --no-audit --no-fund && npm run build"
chmod -R a+rX "$APP_DIR/frontend/dist"

# Met à jour les fichiers système au cas où ils ont changé
install -m 644 "$APP_DIR/deploy/koroba-chat.service" /etc/systemd/system/koroba-chat.service
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/koroba-backup
systemctl daemon-reload
systemctl restart koroba-chat

sleep 2
curl -fsS http://127.0.0.1:3000/ >/dev/null && echo "==> Mise à jour terminée, backend OK" \
  || { echo "!! Le backend ne répond pas : journalctl -u koroba-chat -n 50" >&2; exit 1; }
