-- Messages vocaux : rangés comme les photos (même dossier, même limite de place).
ALTER TABLE attachments ADD COLUMN kind TEXT NOT NULL DEFAULT 'photo'; -- 'photo' | 'voice'
ALTER TABLE attachments ADD COLUMN mime TEXT;                          -- NULL = image/jpeg
ALTER TABLE attachments ADD COLUMN duration INTEGER;                   -- vocal : durée en ms
ALTER TABLE attachments ADD COLUMN peaks TEXT;                         -- vocal : forme du son, valeurs 0-100 séparées par des virgules
ALTER TABLE reports ADD COLUMN has_voice INTEGER NOT NULL DEFAULT 0;
