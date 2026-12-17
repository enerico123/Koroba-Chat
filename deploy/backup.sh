#!/usr/bin/env bash
# Sauvegarde cohérente de la base (même si le serveur tourne), 14 copies conservées.
# Lancé chaque nuit par cron (installé par install.sh). Manuel : sudo koroba-backup
set -euo pipefail

DB=/var/lib/koroba-chat/database.db
DEST=/var/backups/koroba-chat
KEEP=14

[ -f "$DB" ] || { echo "Pas encore de base à sauvegarder ($DB)"; exit 0; }
mkdir -p "$DEST"
chmod 700 "$DEST"

FILE="$DEST/database-$(date +%Y%m%d-%H%M%S).db"
sqlite3 "$DB" ".backup '$FILE'"
gzip -f "$FILE"
echo "$(date -Is) sauvegarde : $FILE.gz"

# Garder seulement les $KEEP plus récentes
ls -1t "$DEST"/database-*.db.gz 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm --
