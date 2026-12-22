const fs = require('fs')

// Envoi d'emails (mot de passe oublié, confirmation d'email) par SMTP : variables SMTP_HOST, SMTP_PORT, SMTP_USER,
// SMTP_PASS, MAIL_FROM. Les liens des mails pointent vers APP_URL (adresse fixe du site : jamais déduite de la requête).
// Sans configuration, la fonction est simplement désactivée (l'appli le sait via /auth/config).
// MAIL_LOG_FILE (tests) : les mails sont écrits dans ce fichier au lieu d'être envoyés.
const appUrl = () => (process.env.APP_URL || '').trim().replace(/\/+$/, '')
const smtpConfigured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
const enabled = () => !!(process.env.MAIL_LOG_FILE || smtpConfigured()) && !!appUrl()

let transport = null
const getTransport = () => {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT) || 465
    transport = require('nodemailer').createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000
    })
  }
  return transport
}

const sendMail = async ({ to, subject, text, html }) => {
  if (process.env.MAIL_LOG_FILE) {
    fs.appendFileSync(process.env.MAIL_LOG_FILE, JSON.stringify({ to, subject, text, html }) + '\n')
    return
  }
  await getTransport().sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, html
  })
}

// Message au démarrage : on voit tout de suite si les mails sont actifs
const describe = () => {
  if (enabled()) return `Emails activés (${process.env.MAIL_LOG_FILE ? 'fichier de test' : process.env.SMTP_HOST}), liens vers ${appUrl()}`
  if (smtpConfigured() || process.env.MAIL_LOG_FILE) return 'Emails DÉSACTIVÉS : APP_URL manquant (ex. APP_URL=https://mon-site.duckdns.org)'
  return 'Emails désactivés (SMTP non configuré)'
}

module.exports = { enabled, appUrl, sendMail, describe }
