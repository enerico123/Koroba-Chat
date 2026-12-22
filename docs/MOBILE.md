# Koroba-Chat sur téléphone

## Installer l'appli sur l'écran d'accueil
- **Chrome (Android, PC)** : un bandeau « Installer Koroba-Chat » apparaît en haut de la liste ; un clic suffit.
- **iPhone / iPad (Safari ou Chrome)** : Apple interdit tout bouton automatique. Le bandeau ouvre un guide :
  *Partager → Sur l'écran d'accueil → Ajouter*, puis ouvre l'appli depuis sa nouvelle icône.

L'appli installée se lance sans barre d'adresse. Seule la « coquille » est disponible hors ligne ; les messages viennent toujours du serveur.

## Notifications
Elles marchent même appli fermée, mais :
- sur **iPhone**, uniquement dans l'appli **installée** (iOS 16.4 minimum) ;
- il faut les activer dans l'appli : cloche → « Notifications sur cet appareil », puis accepter. « Envoyer une notification de test » vérifie que tout arrive.
- aucune notification n'est envoyée tant que l'appli est ouverte et visible ;
- se déconnecter (ou changer de mot de passe) coupe les notifications de l'appareil.

Côté serveur : clés VAPID créées au premier démarrage et gardées dans la base (donc dans les sauvegardes) ; rien à configurer.
Option : `VAPID_SUBJECT=mailto:toi@exemple.fr` dans `backend/.env`.

## Mettre à jour / vider le cache
L'appli se met à jour toute seule au lancement (la page est toujours demandée au serveur en premier). Si une ancienne version persiste :
- iPhone : fermer complètement l'appli (glisser vers le haut) et la rouvrir ; sinon supprimer l'icône et la réinstaller ;
- Safari : Réglages → Apps → Safari → Avancé → Données de sites web → supprimer « koroba ».

## Plus tard : une vraie appli iOS (App Store)
Le frontend est prêt pour être emballé avec [Capacitor](https://capacitorjs.com) :
1. `VITE_API_BASE=https://ton-domaine/api VITE_SOCKET_URL=https://ton-domaine npm run build` dans `frontend/` (l'appli native n'a plus la même origine que le serveur).
2. Ajouter dans `backend/.env` : `CORS_ORIGIN=capacitor://localhost,https://localhost` (origines de l'appli native, selon la plateforme).
3. `npm i @capacitor/core @capacitor/cli @capacitor/ios`, `npx cap init`, `npx cap add ios`, `npx cap sync`, puis Xcode (compte développeur Apple requis pour publier).
4. **Notifications** : le Web Push ne fonctionne pas dans une appli native. Il faudra le plugin `@capacitor/push-notifications` et un envoi via APNs (Apple) ; la table `push_subscriptions` et `services/push.js` sont l'endroit où brancher ce second canal.
5. Connexion Google : ajouter un identifiant OAuth de type iOS chez Google et utiliser un plugin de connexion natif ; le serveur vérifie déjà les jetons Google (`auth/google.js`), il suffira d'accepter ce 2ᵉ identifiant client.
