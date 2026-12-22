-- Curseur de lecture : dernier message lu par chaque membre dans chaque conversation.
-- Les non lus = messages plus récents que ce curseur (remplace message_status, trop coûteuse).
ALTER TABLE conversation_members ADD COLUMN last_read_message_id INTEGER NOT NULL DEFAULT 0;

-- Les conversations existantes partent de "tout est lu", pour ne pas afficher des centaines de non lus d'un coup
UPDATE conversation_members
SET last_read_message_id = COALESCE(
  (SELECT MAX(id) FROM messages WHERE messages.conversation_id = conversation_members.conversation_id), 0
);
