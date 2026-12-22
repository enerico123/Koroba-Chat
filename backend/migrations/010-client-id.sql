-- Envoi fiable : le client donne un identifiant unique à chaque message. Si la connexion coupe et que le client
-- renvoie le même message, le serveur reconnaît le doublon au lieu de le créer une 2e fois.
ALTER TABLE messages ADD COLUMN client_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_client ON messages (sender_id, client_id) WHERE client_id IS NOT NULL;
