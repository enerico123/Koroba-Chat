-- GIF Giphy joint à un message : JSON { id, url, width, height }. Le fichier reste chez Giphy (ses règles interdisent d'en garder une copie).
ALTER TABLE messages ADD COLUMN gif TEXT;
-- Copie de l'adresse du GIF signalé (le message peut être supprimé ensuite)
ALTER TABLE reports ADD COLUMN gif_url TEXT;
