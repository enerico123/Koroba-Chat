-- Suppression de compte : la ligne du compte est conservée « vidée » (pseudo « Ancien membre #N », email et mot de passe inutilisables),
-- pour que l'historique des discussions des autres reste cohérent. Ses messages, photos et réactions sont effacés.
ALTER TABLE users ADD COLUMN deleted_at DATETIME;
