-- Clé unique d'une discussion privée ("petitId:grandId") : empêche deux conversations 1-à-1 entre les mêmes personnes
ALTER TABLE conversations ADD COLUMN dm_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_conversations_dm_key ON conversations (dm_key) WHERE dm_key IS NOT NULL;
