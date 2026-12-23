# GIFs (GIPHY)

Le bouton « + » d'une discussion propose **Photo** ou **GIF** dès qu'une clé GIPHY est réglée sur le serveur. Sans clé, il ouvre directement les photos.

## Activer

1. Crée un compte sur <https://developers.giphy.com/dashboard/>, puis **Create an API Key** → **API** (pas SDK). Mets par exemple `Koroba-Chat` comme nom et « messagerie privée entre amis » comme description, plateforme **Web**.
2. Sur le serveur, ajoute la clé dans `/opt/koroba-chat/backend/.env` :
   ```
   GIPHY_API_KEY=ta-cle
   ```
3. `sudo systemctl restart koroba-chat`. Les applis déjà ouvertes affichent l'option à la reconnexion.

## Bon à savoir

- La clé est envoyée aux appareils des membres connectés : c'est normal, GIPHY **impose** que l'appli l'appelle directement, sans passer par notre serveur, et sans garder de copie des GIFs ni des résultats.
- Une clé gratuite (« beta ») permet **100 appels par heure pour toute l'appli** : ouvrir le sélecteur, faire une recherche ou charger la suite compte pour un appel. Au-delà, un message invite à réessayer plus tard. Pour lever la limite : « Upgrade to Production » dans le tableau de bord GIPHY.
- Un GIF ne prend pas de place sur le serveur : seule son adresse est enregistrée, et seules les adresses de GIPHY sont acceptées.
- Les résultats sont limités au classement `pg-13`. La mention « Powered by GIPHY » est obligatoire.
- GIPHY voit l'adresse IP de ceux qui cherchent ou affichent un GIF (indiqué dans la page Confidentialité).
