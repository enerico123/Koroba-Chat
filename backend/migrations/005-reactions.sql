-- Réactions emoji sur les messages : une personne peut poser plusieurs emojis différents, chacun une seule fois
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id  INTEGER NOT NULL,
  user_id     INTEGER NOT NULL,
  emoji       TEXT    NOT NULL,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_reactions_message ON message_reactions (message_id);
