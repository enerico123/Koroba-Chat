-- Discussion en sourdine (par personne et par discussion) : plus de notification push ni de son pour elle.
ALTER TABLE conversation_members ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;
