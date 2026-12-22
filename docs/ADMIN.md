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

## Ailleurs dans la doc
- Déploiement automatique : [CICD.md](CICD.md) · Connexion Google : [GOOGLE.md](GOOGLE.md)
