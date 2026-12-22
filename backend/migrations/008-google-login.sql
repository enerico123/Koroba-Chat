-- Connexion Google : identifiant Google ("sub") du compte, unique. NULL pour les comptes email + mot de passe.
ALTER TABLE users ADD COLUMN google_sub TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;
