const express = require('express')
const router = express.Router()

// Pages publiques : politique de confidentialité et support (exigées par l'App Store, utiles à tout le monde).
// SUPPORT_EMAIL : adresse de contact affichée. Jamais déduite des autres réglages, car ces pages sont publiques.
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const contact = () => {
  const email = (process.env.SUPPORT_EMAIL || '').trim()
  return email
    ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>`
    : "la personne qui t'a invité sur Koroba-Chat (elle administre ce serveur)"
}

const page = (title, body) => `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Koroba-Chat</title>
<style>
:root{color-scheme:light dark}
body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",Arial,sans-serif;max-width:720px;margin:0 auto;padding:24px 20px 60px;background:#fff;color:#151a26}
h1{font-size:26px;line-height:1.25}h2{font-size:19px;margin-top:32px}a{color:#3a55d8}.muted{color:#5b6474;font-size:14px}li{margin:6px 0}
@media (prefers-color-scheme:dark){body{background:#0d0f14;color:#e8eaf0}a{color:#8ea4ff}.muted{color:#9aa3b5}}
</style></head><body>${body}
<p class="muted" style="margin-top:40px"><a href="confidentialite">Confidentialité</a> · <a href="support">Support</a> · <a href="/">Ouvrir Koroba-Chat</a></p>
</body></html>`

const privacy = () => page('Politique de confidentialité', `
<h1>Politique de confidentialité</h1>
<p class="muted">Dernière mise à jour : 23 décembre 2026</p>
<p>Koroba-Chat est une messagerie privée entre amis. Il n'y a ni publicité, ni outil de mesure d'audience, ni revente de données.</p>

<h2>Ce qui est enregistré</h2>
<ul>
<li><strong>Ton compte</strong> : pseudo, adresse email, mot de passe (sous forme d'empreinte illisible), date d'inscription, dernière connexion et photo de profil si tu en mets une. Avec la connexion Google : l'identifiant de ton compte Google.</li>
<li><strong>Tes discussions</strong> : messages, photos, messages vocaux et GIFs envoyés, réactions, groupes et leurs membres, messages lus, discussions en sourdine.</li>
<li><strong>Les notifications</strong> : l'adresse technique de ton appareil, si tu les actives.</li>
<li><strong>Les blocages et signalements</strong> : qui tu as bloqué, et les messages signalés.</li>
<li><strong>Ton adresse IP</strong> : utilisée en mémoire pour limiter les abus (trop de tentatives de connexion, par exemple).</li>
</ul>
<p>Les photos sont réduites sur ton appareil avant l'envoi, ce qui retire les informations cachées comme le lieu de prise de vue. Le micro n'est utilisé que pendant l'enregistrement d'un message vocal, quand tu touches le bouton micro.</p>

<h2>À quoi ça sert</h2>
<p>Uniquement à faire fonctionner la messagerie : te connecter, transmettre tes messages, te prévenir, et protéger le service contre les abus.</p>

<h2>Qui peut lire tes messages</h2>
<p>Les membres de la discussion. Les échanges avec le serveur sont chiffrés (HTTPS), mais les messages <strong>ne sont pas chiffrés de bout en bout</strong> : la personne qui administre le serveur a techniquement accès à la base de données. Si un message est signalé, elle en reçoit une copie pour l'examiner.</p>

<h2>Services extérieurs utilisés</h2>
<ul>
<li><strong>Oracle Cloud</strong> héberge le serveur.</li>
<li><strong>Apple, Google ou Mozilla</strong>, selon ton navigateur, acheminent les notifications. Leur contenu est chiffré jusqu'à ton appareil.</li>
<li><strong>Google</strong> : si tu choisis « Continuer avec Google », et pour l'envoi des emails (confirmation d'adresse, mot de passe oublié, signalements). Le bouton Google est chargé depuis ses serveurs sur l'écran de connexion.</li>
<li><strong>GIPHY</strong> fournit les GIFs. Quand tu en cherches un ou qu'un GIF s'affiche dans une discussion, ton appareil contacte directement ses serveurs : GIPHY voit donc ta recherche et ton adresse IP, mais ni ton compte ni tes messages.</li>
</ul>

<h2>Combien de temps</h2>
<ul>
<li>Ton compte et tes messages : tant que tu ne les supprimes pas.</li>
<li>Les photos et les messages vocaux : l'espace est limité, les plus anciens sont effacés quand il est plein.</li>
<li>Les signalements : jusqu'à leur traitement, puis 90 jours.</li>
<li>Les sauvegardes : seules les 14 dernières sont gardées (une par nuit, et une avant chaque mise à jour). Une donnée supprimée peut donc y rester jusqu'à deux semaines.</li>
</ul>

<h2>Supprimer tes données</h2>
<p>Dans l'appli : <strong>Mon profil → Supprimer mon compte</strong>. Tes messages, photos, vocaux et réactions sont effacés, et ton pseudo et ton email sont retirés de ton compte. Peuvent rester : les annonces de groupe qui citent ton ancien pseudo (« X a ajouté Y ») et les copies de messages signalés, pour la durée indiquée plus haut.</p>

<h2>Tes droits</h2>
<p>Tu peux demander à consulter, corriger, récupérer ou effacer tes données en écrivant à ${contact()}. En France, tu peux aussi saisir la <a href="https://www.cnil.fr">CNIL</a>.</p>`)

const support = () => page('Support', `
<h1>Aide et support</h1>
<p>Une question, un problème, un abus à signaler ? Écris à ${contact()}.</p>
<h2>Questions fréquentes</h2>
<ul>
<li><strong>Mot de passe oublié</strong> : sur l'écran de connexion, touche « Mot de passe oublié ? ». Regarde aussi dans les spams.</li>
<li><strong>Pas de notifications</strong> : touche la cloche en haut de la liste des discussions et active-les. Sur iPhone, Koroba-Chat doit être installé sur l'écran d'accueil.</li>
<li><strong>Signaler un message</strong> : appui long sur le message, puis « Signaler ».</li>
<li><strong>Bloquer quelqu'un</strong> : appui long sur un de ses messages, puis « Bloquer ». Pour débloquer : Mon profil.</li>
<li><strong>Supprimer mon compte</strong> : Mon profil, tout en bas.</li>
</ul>`)

const send = (html) => (req, res) => res.set('Cache-Control', 'no-cache').type('html').send(html())
router.get('/confidentialite', send(privacy))
router.get('/support', send(support))

module.exports = router
