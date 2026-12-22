#!/usr/bin/env bash
# À lancer UNE fois sur le serveur : autorise la clé SSH du déploiement automatique (GitHub Actions).
# La clé est verrouillée : elle ne peut exécuter QUE la mise à jour (deploy/update.sh main), rien d'autre
# (pas de shell, pas de redirection de ports).
#   bash /opt/koroba-chat/deploy/ci-authorize.sh "ssh-ed25519 AAAA... koroba-chat-ci"
set -euo pipefail

PUBKEY="${1:-}"
case "$PUBKEY" in
  ssh-ed25519\ *|ssh-rsa\ *|ecdsa-sha2-*) ;;
  *) echo "Usage : $0 \"<clé publique complète>\"" >&2; exit 1 ;;
esac
case "$PUBKEY" in *\"*|*$'\n'*) echo "Clé invalide." >&2; exit 1 ;; esac

AUTH="$HOME/.ssh/authorized_keys"
install -m 700 -d "$HOME/.ssh"
touch "$AUTH"; chmod 600 "$AUTH"

KEY_BODY=$(echo "$PUBKEY" | awk '{print $2}')
if grep -qF "$KEY_BODY" "$AUTH"; then
  echo "Cette clé est déjà autorisée."; exit 0
fi

echo "restrict,command=\"sudo bash /opt/koroba-chat/deploy/update.sh main\" $PUBKEY" >> "$AUTH"
echo "Clé ajoutée à $AUTH (limitée à la mise à jour)."
echo "Empreinte du serveur à mettre dans le secret DEPLOY_HOST_KEY :"
ssh-keyscan -t ed25519 localhost 2>/dev/null | sed 's/^localhost/<HOTE>/' || true
