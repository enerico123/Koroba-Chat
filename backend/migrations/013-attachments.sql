-- Photos dans les discussions. Les fichiers sont sur le disque (dossier "attachments" à côté de la base), pas dans la base.
-- available = 0 quand le fichier a été supprimé (quota dépassé : les plus anciennes disparaissent, ou message supprimé).
CREATE TABLE attachments (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  uploader_id     INTEGER NOT NULL,
  message_id      INTEGER,            -- NULL tant que la photo est envoyée mais pas encore rattachée à un message
  file            TEXT NOT NULL,      -- nom aléatoire du fichier
  size            INTEGER NOT NULL,
  width           INTEGER,
  height          INTEGER,
  available       INTEGER NOT NULL DEFAULT 1,
  created_at      DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX idx_attachments_message ON attachments(message_id) WHERE message_id IS NOT NULL;
CREATE INDEX idx_attachments_conversation ON attachments(conversation_id);
CREATE INDEX idx_attachments_available ON attachments(available, id);
