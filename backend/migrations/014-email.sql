-- Vérification d'email et mot de passe oublié par lien.
-- Les comptes qui existent déjà sont considérés comme vérifiés (ils ne seront pas gênés par la nouveauté).
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
UPDATE users SET email_verified = 1;

-- Liens envoyés par mail. On ne garde que l'empreinte du jeton (un vol de la base ne donne pas les liens).
CREATE TABLE email_tokens (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL,
  purpose    TEXT NOT NULL,            -- 'reset' (mot de passe oublié) ou 'verify' (confirmation d'email)
  token_hash TEXT NOT NULL UNIQUE,
  email      TEXT NOT NULL,            -- l'adresse à laquelle le lien a été envoyé
  expires_at DATETIME NOT NULL,
  used_at    DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_email_tokens_user ON email_tokens(user_id, purpose);
