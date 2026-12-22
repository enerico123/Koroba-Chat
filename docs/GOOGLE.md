# Connexion avec Google

Le bouton « Continuer avec Google » n'apparaît que si le serveur connaît un `GOOGLE_CLIENT_ID`.
Sans lui, l'appli fonctionne exactement comme avant (email + mot de passe). Aucun secret n'est nécessaire.

## 1. Créer l'identifiant chez Google (une seule fois, ~10 min)

1. Va sur <https://console.cloud.google.com/> avec ton compte Google, et crée un projet (ex. « Koroba-Chat »).
2. Menu **API et services → Écran de consentement OAuth** :
   - Type d'utilisateur : **Externe**.
   - Nom de l'appli : `Koroba-Chat`, email d'assistance : le tien, email du développeur : le tien.
   - Champs d'application (scopes) : ne rien ajouter (email, profil et openid par défaut suffisent).
   - À la fin, clique sur **Publier l'application** (état « En production »). Il n'y a pas de vérification à passer
     avec ces droits de base. Si tu la laisses en « Test », seuls les comptes ajoutés à la main pourront se connecter.
3. Menu **API et services → Identifiants → Créer des identifiants → ID client OAuth** :
   - Type : **Application Web**.
   - **Origines JavaScript autorisées** : `https://koroba-chat.duckdns.org`
     (pour tester en local, ajoute aussi `http://localhost:5173`).
   - **URI de redirection autorisés** : `https://koroba-chat.duckdns.org/api/auth/google/redirect`
     (utilisé par l'appli installée sur l'écran d'accueil de l'iPhone).
4. Copie l'**ID client** (il se termine par `.apps.googleusercontent.com`). Ce n'est pas un secret.

## 2. Le donner au serveur

Sur le serveur (SSH) :

```bash
echo 'GOOGLE_CLIENT_ID=COLLE_ICI_L_ID_CLIENT' | sudo tee -a /opt/koroba-chat/backend/.env
sudo systemctl restart koroba-chat
curl -s https://koroba-chat.duckdns.org/api/auth/config   # doit afficher ton ID client
```

Recharge la page de connexion : le bouton Google apparaît.

## Comment ça marche

- Le navigateur obtient de Google un jeton signé ; le serveur le vérifie (signature, expiration, audience = ton ID client)
  et exige que l'email soit **vérifié par Google**.
- Premier passage : un compte est créé, avec comme pseudo ton nom Google (suivi d'un chiffre s'il est pris).
  Les inscriptions fermées (`ALLOW_REGISTRATION=false`) bloquent aussi la création par Google.
- Si un compte existe déjà avec le même email (inscription par mot de passe), il est **relié** au compte Google.
- Un compte créé par Google n'a pas de mot de passe utilisable : il se connecte toujours via Google.
- Sur téléphone, dans l'appli installée, la connexion se fait par redirection (plus fiable que les popups sous iOS).
