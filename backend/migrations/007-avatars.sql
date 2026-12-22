-- Photo de profil : image JPEG réduite (≈256 px, quelques Ko) stockée dans la base, donc incluse dans les sauvegardes.
-- avatar_v change à chaque modification : il sert à renouveler le cache des navigateurs.
ALTER TABLE users ADD COLUMN avatar BLOB;
ALTER TABLE users ADD COLUMN avatar_v INTEGER NOT NULL DEFAULT 0;
