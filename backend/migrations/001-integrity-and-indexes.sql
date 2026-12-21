-- Nettoie d'éventuels doublons de membres (anciens bugs) puis les interdit pour de bon
DELETE FROM conversation_members
WHERE rowid NOT IN (
  SELECT MIN(rowid) FROM conversation_members GROUP BY conversation_id, user_id
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_members_conv_user ON conversation_members (conversation_id, user_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON conversation_members (user_id);

-- Historique d'une conversation (pagination, comptage des non lus)
CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages (conversation_id, id);
