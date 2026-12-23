# Administration (depuis le serveur)

L'outil `koroba-admin` est installé par le déploiement. Il n'existe **pas** d'API pour ça : il faut être connecté en SSH
au serveur, donc seul le propriétaire peut s'en servir.

## Mot de passe oublié

```bash
sudo koroba-admin list                       # voir les comptes (pseudo, email, type de connexion)
sudo koroba-admin reset-password malik       # pseudo, email ou numéro de compte
```

La commande affiche un **mot de passe temporaire** (12 caractères, sans lettres ambiguës) : transmets-le à la personne.
Elle se connecte, puis change son mot de passe dans **Profil → Mot de passe**.

- Tous les appareils du compte sont déconnectés (au plus tard en 30 secondes pour ceux qui sont ouverts).
- Les notifications des anciens appareils sont coupées ; la personne les réactive sur son appareil.
- Pour choisir toi-même le mot de passe : `sudo koroba-admin reset-password malik --password MonMotDePasse`.
- Un compte créé via Google peut aussi recevoir un mot de passe de cette façon (il pourra alors se connecter des deux manières).

> Si `koroba-admin` n'existe pas encore sur le serveur, il est installé au prochain déploiement
> (ou : `sudo install -m 755 /opt/koroba-chat/deploy/koroba-admin /usr/local/bin/koroba-admin`).

Si les emails sont activés ([EMAIL.md](EMAIL.md)), les gens peuvent aussi le faire eux-mêmes avec « Mot de passe oublié ? » ; cette commande reste le secours.

## Signalements et modération

Quand quelqu'un signale un message (menu du message → « Signaler »), tu reçois un mail (adresse `ADMIN_EMAIL`, ou `SMTP_USER` par défaut) et le signalement est conservé avec une copie du message.

```bash
sudo koroba-admin reports                 # signalements en attente (qui, quoi, motif, copie du message)
sudo koroba-admin reports resolve 3       # marquer le n°3 comme traité
sudo koroba-admin delete-user malik       # supprimer le compte d'un abuseur (mêmes effets que « Supprimer mon compte »)
```
Apple (App Store) demande de traiter les signalements rapidement (en pratique sous 24 h) : regarde le mail.

Côté utilisateur, **bloquer** quelqu'un masque ses messages, coupe les messages privés dans les deux sens et les notifications ; ça se défait dans Mon profil.

## Suppression de compte

Chacun peut supprimer son compte dans **Mon profil**, tout en bas (confirmé par le mot de passe, ou par le pseudo pour un compte Google sans mot de passe).
Ce qui se passe, et que tu peux expliquer à tes amis :
- ses messages deviennent « supprimés », ses photos sont effacées du serveur, ses réactions disparaissent ;
- il quitte tous ses groupes (un nouvel admin est nommé si besoin ; un groupe resté vide disparaît) ;
- ses discussions privées restent chez l'autre personne, sous le nom « Ancien membre #N » ;
- son pseudo et son email redeviennent libres : il peut se réinscrire plus tard, avec un compte tout neuf.

Rien n'est récupérable ensuite, sauf en restaurant une sauvegarde de la base.

## Place prise par les photos et les vocaux

```bash
sudo koroba-admin storage
```
Affiche le nombre de photos et de vocaux, la place utilisée sur la limite commune (5 Go par défaut) et combien ont été supprimés pour faire de la place.
Pour changer la limite : `ATTACHMENTS_MAX_MB=3000` dans `/opt/koroba-chat/backend/.env`, puis `sudo systemctl restart koroba-chat`.

Quand la limite est dépassée, les photos et vocaux les **plus anciens** sont supprimés un par un (le message reste, avec « Photo indisponible » ou « Vocal indisponible »). Une minute de vocal pèse de 0,4 à 1 Mo.
Supprimer un message ou une discussion supprime aussi ses photos et vocaux. Un fichier envoyé mais jamais publié est effacé au bout d'une heure.

## Ailleurs dans la doc
- Déploiement automatique : [CICD.md](CICD.md) · Connexion Google : [GOOGLE.md](GOOGLE.md)
