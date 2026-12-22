-- Photo de groupe : même principe que la photo de profil (JPEG réduit, stocké en base, numéro de version pour le cache)
ALTER TABLE conversations ADD COLUMN avatar BLOB;
ALTER TABLE conversations ADD COLUMN avatar_v INTEGER NOT NULL DEFAULT 0;
