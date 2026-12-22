# Emails : mot de passe oublié et confirmation d'adresse

Koroba-Chat envoie des mails par SMTP (rien d'autre n'est envoyé : pas de newsletter). Sans configuration, la fonction est **désactivée** :
le lien « Mot de passe oublié ? » n'apparaît pas et personne n'est gêné (reset à la main avec `koroba-admin`, voir [ADMIN.md](ADMIN.md)).

## Ce que ça fait
- **Mot de passe oublié ?** (écran de connexion) : la personne saisit son email, reçoit un lien valable **30 minutes**, utilisable **une seule fois**.
  Elle choisit un nouveau mot de passe ; tous ses appareils sont déconnectés. La réponse est la même que l'adresse existe ou non (on ne révèle pas qui a un compte).
- **Confirmation d'email** : à l'inscription un mail part avec un lien (valable 48 h). Tant que l'adresse n'est pas confirmée, un bandeau rappelle de le faire
  (avec un bouton « Renvoyer »), mais le compte reste utilisable. Les comptes existants et les comptes Google sont déjà confirmés.
- Un compte créé à la main avec une adresse jamais confirmée, puis relié à Google avec la même adresse : le mot de passe d'origine est neutralisé
  (personne ne peut s'inscrire avec l'email d'un autre pour garder la main sur son compte).
- Anti-abus : 5 demandes de « mot de passe oublié » / 15 min / IP, un seul mail par minute et par compte.

## Mettre en place avec Gmail (gratuit, ~500 mails/jour)
1. Crée une adresse Gmail dédiée (ex. `korobahelp@gmail.com`).
2. Active la **validation en 2 étapes** sur ce compte, puis crée un **mot de passe d'application** : <https://myaccount.google.com/apppasswords> (16 lettres).
3. Sur le serveur : `sudo nano /opt/koroba-chat/backend/.env`, ajoute (sans espaces dans le mot de passe) :
   ```
   APP_URL=https://koroba-chat.duckdns.org
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_USER=korobahelp@gmail.com
   SMTP_PASS=xxxxxxxxxxxxxxxx
   MAIL_FROM=Koroba-Chat <korobahelp@gmail.com>
   ```
4. `sudo systemctl restart koroba-chat`, puis `journalctl -u koroba-chat -n 20` : la ligne **« Emails activés … »** confirme que c'est bon.
   « Emails DÉSACTIVÉS : APP_URL manquant » = il manque la ligne `APP_URL`.

`APP_URL` est l'adresse utilisée dans les liens des mails : elle est fixe (jamais déduite de la requête) pour qu'on ne puisse pas fabriquer de faux liens.

## Autre service que Gmail
Brevo, Resend, Mailgun… fonctionnent pareil : mets leur serveur SMTP, identifiant et mot de passe dans `SMTP_*`. Avec un vrai nom de domaine à toi
(pas `duckdns.org`), ces services évitent mieux les spams.

## Dépannage
- **Rien n'arrive** : regarde dans les **spams**, puis `journalctl -u koroba-chat -f` pendant une demande (« Envoi du mail … impossible » donne la raison :
  mot de passe d'application faux, validation en 2 étapes non activée…).
- Le mot de passe d'application ne se confond pas avec le mot de passe Gmail : si tu le perds, supprime-le sur la page Google et crées-en un autre.
