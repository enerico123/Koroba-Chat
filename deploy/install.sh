#!/usr/bin/env bash
# Installation de Koroba-Chat sur Ubuntu (x86 ou ARM, ex: Oracle Cloud Free Tier).
#
#   sudo git clone https://github.com/enerico123/Koroba-Chat.git /opt/koroba-chat
#   sudo bash /opt/koroba-chat/deploy/install.sh mon-site.duckdns.org   # HTTPS automatique
#   sudo bash /opt/koroba-chat/deploy/install.sh                        # sans domaine : HTTP sur l'IP
#
# Idempotent : on peut le relancer sans danger (ne touche ni au .env ni à la base).
set -euo pipefail

APP_DIR=/opt/koroba-chat
APP_USER=koroba
DATA_DIR=/var/lib/koroba-chat
DOMAIN="${1:-}"

log()  { echo -e "\033[1;32m==>\033[0m $*"; }
warn() { echo -e "\033[1;33m!!\033[0m  $*"; }
die()  { echo -e "\033[1;31mxx\033[0m  $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Lance ce script avec sudo."
[ -f "$APP_DIR/backend/server.js" ] || die "Le dépôt doit être cloné dans $APP_DIR (voir l'en-tête du script)."
cd "$APP_DIR"

# --- 1. Paquets : Node.js 22, Caddy, sqlite3 (CLI), outils de build ---
log "Installation des paquets système"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git sqlite3 build-essential python3 \
  debian-keyring debian-archive-keyring apt-transport-https cron >/dev/null

NODE_MAJOR=0
command -v node >/dev/null && NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  log "Installation de Node.js 22 (NodeSource)"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
log "Node $(node -v) / npm $(npm -v)"

if ! command -v caddy >/dev/null; then
  log "Installation de Caddy"
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq
  apt-get install -y -qq caddy >/dev/null
fi

# --- 2. Utilisateur dédié + dossier de données ---
id "$APP_USER" >/dev/null 2>&1 || { log "Création de l'utilisateur $APP_USER"; useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"; }
mkdir -p "$DATA_DIR"
chown "$APP_USER:$APP_USER" "$DATA_DIR"
chmod 700 "$DATA_DIR"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

# --- 3. Secret JWT (créé une seule fois) ---
if [ ! -f "$APP_DIR/backend/.env" ]; then
  log "Création de backend/.env avec un JWT_SECRET aléatoire"
  umask 077
  echo "JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")" > "$APP_DIR/backend/.env"
  chown "$APP_USER:$APP_USER" "$APP_DIR/backend/.env"
else
  log "backend/.env existe déjà : conservé"
fi
chmod 600 "$APP_DIR/backend/.env"

# --- 4. Dépendances + build du frontend ---
log "Installation des dépendances et build du frontend (peut prendre quelques minutes)"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/backend' && npm ci --omit=dev --no-audit --no-fund"
sudo -u "$APP_USER" bash -c "cd '$APP_DIR/frontend' && npm ci --no-audit --no-fund && npm run build"
chmod -R a+rX "$APP_DIR/frontend/dist"
chmod a+x "$APP_DIR"   # pour que Caddy (autre utilisateur) puisse lire dist/

# --- 5. Service systemd du backend ---
log "Service systemd koroba-chat"
install -m 644 "$APP_DIR/deploy/koroba-chat.service" /etc/systemd/system/koroba-chat.service
systemctl daemon-reload
systemctl enable koroba-chat >/dev/null
systemctl restart koroba-chat

# --- 6. Caddy (reverse proxy + HTTPS) ---
SITE=":80"
[ -n "$DOMAIN" ] && SITE="$DOMAIN"

# Le port 80 (et 443) ne doit pas déjà être utilisé par autre chose que Caddy
for port in 80 443; do
  owner="$(ss -ltnpH "sport = :$port" 2>/dev/null | grep -v '"caddy"' || true)"
  if [ -n "$owner" ]; then
    warn "Le port $port est déjà utilisé par un autre programme :"; echo "$owner"
    die "Libère-le (ou adapte deploy/Caddyfile.template) puis relance le script."
  fi
done

if [ -f /etc/caddy/Caddyfile ] && ! grep -q "managed by koroba-chat" /etc/caddy/Caddyfile; then
  cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.bak-$(date +%s)"
  warn "Ancien Caddyfile sauvegardé dans /etc/caddy/Caddyfile.bak-*"
fi
sed "s|__SITE__|$SITE|" "$APP_DIR/deploy/Caddyfile.template" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable caddy >/dev/null
systemctl restart caddy

# --- 7. Pare-feu de la machine (Oracle Ubuntu bloque tout sauf SSH par défaut) ---
if command -v iptables >/dev/null && iptables -S INPUT 2>/dev/null | grep -q -- "-j REJECT"; then
  for port in 80 443; do
    if ! iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
      log "Ouverture du port $port dans iptables"
      iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
    fi
  done
  if command -v netfilter-persistent >/dev/null; then netfilter-persistent save >/dev/null
  else warn "iptables-persistent absent : les règles ne survivront pas à un redémarrage (apt install iptables-persistent)"; fi
fi

# --- 8. Sauvegarde quotidienne de la base ---
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/koroba-backup
install -m 755 "$APP_DIR/deploy/koroba-admin" /usr/local/bin/koroba-admin
echo "17 4 * * * root /usr/local/bin/koroba-backup >> /var/log/koroba-backup.log 2>&1" > /etc/cron.d/koroba-chat-backup
chmod 644 /etc/cron.d/koroba-chat-backup

# --- 9. Vérification ---
sleep 2
if curl -fsS http://127.0.0.1:3000/ >/dev/null; then log "Backend OK"; else warn "Le backend ne répond pas : journalctl -u koroba-chat -n 50"; fi

echo
log "Terminé !"
if [ -n "$DOMAIN" ]; then echo "    Site : https://$DOMAIN   (Caddy obtient le certificat tout seul, 1 minute max)"
else echo "    Site : http://$(curl -fsS https://ifconfig.me 2>/dev/null || echo '<IP-DU-SERVEUR>')   (HTTP seulement : prends un domaine pour le HTTPS)"; fi
warn "N'oublie pas d'ouvrir les ports 80 et 443 dans la console Oracle (Security List / NSG) — voir docs/DEPLOY.md"
