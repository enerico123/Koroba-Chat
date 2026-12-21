-- Type de message : 'text' (normal) ou 'system' ("Alice a ajouté Bob", "Bob a quitté le groupe"…)
ALTER TABLE messages ADD COLUMN type TEXT NOT NULL DEFAULT 'text';
