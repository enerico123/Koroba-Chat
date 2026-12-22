-- token_version : augmenter ce nombre déconnecte TOUS les appareils du compte (changement de mot de passe, réinitialisation).
-- password_set : 0 pour un compte créé via Google (son mot de passe est inconnu de tous) ; passe à 1 quand il en choisit un.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN password_set INTEGER NOT NULL DEFAULT 1;
