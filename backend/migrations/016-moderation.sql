-- Blocage entre utilisateurs et signalements de messages.
CREATE TABLE user_blocks (
  blocker_id INTEGER NOT NULL,
  blocked_id INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX idx_user_blocks_blocked ON user_blocks(blocked_id);

-- Un signalement garde une copie du message (il peut être supprimé ensuite) pour pouvoir le traiter.
CREATE TABLE reports (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id      INTEGER NOT NULL,
  reported_user_id INTEGER NOT NULL,
  conversation_id  INTEGER,
  message_id       INTEGER,
  message_content  TEXT,
  has_photo        INTEGER NOT NULL DEFAULT 0,
  reason           TEXT NOT NULL,
  details          TEXT,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
  handled_at       DATETIME,
  UNIQUE (reporter_id, message_id)
);
CREATE INDEX idx_reports_open ON reports(handled_at);
