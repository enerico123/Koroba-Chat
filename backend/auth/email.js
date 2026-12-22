const crypto = require('crypto')
const { run, get } = require('../services/db')
const { hashPassword } = require('./hash')
const { isValidPassword } = require('../services/validate')
const mailer = require('../services/mailer')

const RESET_MINUTES = 30
const VERIFY_HOURS = 48
const COOLDOWN_SECONDS = 60 // un même compte ne reçoit pas plus d'un lien par minute

const digest = (token) => crypto.createHash('sha256').update(token).digest('hex')
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const recentToken = (userId, purpose) =>
  get(`SELECT 1 AS found FROM email_tokens WHERE user_id = ? AND purpose = ? AND created_at > datetime('now', ?)`, [userId, purpose, `-${COOLDOWN_SECONDS} seconds`])

// Crée un lien (les anciens liens non utilisés du même type sont annulés) ; renvoie le jeton en clair, à mettre dans le mail
const createToken = async (user, purpose, window) => {
  await run('DELETE FROM email_tokens WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [user.id, purpose])
  const token = crypto.randomBytes(32).toString('base64url')
  await run(
    `INSERT INTO email_tokens (user_id, purpose, token_hash, email, expires_at) VALUES (?, ?, ?, ?, datetime('now', ?))`,
    [user.id, purpose, digest(token), user.email, window]
  )
  return token
}

const layout = (title, intro, buttonLabel, link, outro) => ({
  text: `${intro}\n\n${link}\n\n${outro}\n\n— Koroba-Chat`,
  html: `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#151a26">
<h2 style="margin:0 0 12px">${escapeHtml(title)}</h2>
<p style="line-height:1.5">${escapeHtml(intro)}</p>
<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#3a55d8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">${escapeHtml(buttonLabel)}</a></p>
<p style="color:#5b6474;font-size:13px;line-height:1.5">${escapeHtml(outro)}<br>Si le bouton ne marche pas, copie ce lien dans ton navigateur :<br><span style="word-break:break-all">${escapeHtml(link)}</span></p>
</div>`
})

const sendVerification = async (user) => {
  const token = await createToken(user, 'verify', `+${VERIFY_HOURS} hours`)
  const link = `${mailer.appUrl()}/?verify=${token}`
  const body = layout(
    'Confirme ton adresse email',
    `Salut ${user.username}, confirme ton adresse email pour sécuriser ton compte Koroba-Chat.`,
    'Confirmer mon email', link,
    `Ce lien est valable ${VERIFY_HOURS} heures. Si tu n'as pas créé de compte, ignore ce message.`
  )
  await mailer.sendMail({ to: user.email, subject: 'Confirme ton email — Koroba-Chat', ...body })
}

const sendReset = async (user) => {
  const token = await createToken(user, 'reset', `+${RESET_MINUTES} minutes`)
  const link = `${mailer.appUrl()}/?reset=${token}`
  const body = layout(
    'Réinitialise ton mot de passe',
    `Salut ${user.username}, tu as demandé à changer ton mot de passe Koroba-Chat.`,
    'Choisir un nouveau mot de passe', link,
    `Ce lien est valable ${RESET_MINUTES} minutes et ne sert qu'une fois. Si tu n'es pas à l'origine de cette demande, ignore ce message : ton mot de passe ne change pas.`
  )
  await mailer.sendMail({ to: user.email, subject: 'Mot de passe oublié — Koroba-Chat', ...body })
}

// À l'inscription : on envoie le mail de confirmation sans faire attendre (ni échouer) l'inscription
const sendVerificationQuietly = (user) => {
  if (!mailer.enabled()) return
  sendVerification(user).catch((err) => console.error('Envoi du mail de confirmation impossible :', err.message))
}

const notEnabled = (res) => res.status(503).json({ error: "L'envoi d'emails n'est pas activé sur ce serveur" })

// POST /auth/forgot { email } — réponse TOUJOURS identique : on ne révèle pas quelles adresses ont un compte
const forgot = async (req, res) => {
  if (!mailer.enabled()) return notEnabled(res)
  const email = typeof req.body?.email === 'string' ? req.body.email.trim() : ''
  if (!email || email.length > 254) return res.status(400).json({ error: 'Indique ton adresse email' })
  try {
    const user = await get('SELECT id, username, email FROM users WHERE LOWER(email) = LOWER(?)', [email])
    if (user && !(await recentToken(user.id, 'reset'))) {
      await sendReset(user).catch((err) => console.error('Envoi du mail de mot de passe oublié impossible :', err.message))
    }
  } catch (err) {
    console.error('Erreur mot de passe oublié :', err.message)
  }
  res.json({ ok: true })
}

// Cherche un lien valable (bon type, non utilisé, non expiré)
const findValid = (token, purpose) =>
  typeof token === 'string' && token.length >= 20 && token.length <= 100
    ? get(
        `SELECT t.id, t.user_id, t.email FROM email_tokens t
         WHERE t.token_hash = ? AND t.purpose = ? AND t.used_at IS NULL AND t.expires_at > datetime('now')`,
        [digest(token), purpose]
      )
    : Promise.resolve(null)

// Consomme un lien : renvoie false s'il a été utilisé entre-temps (deux clics simultanés)
const consume = async (id) => (await run(`UPDATE email_tokens SET used_at = datetime('now') WHERE id = ? AND used_at IS NULL`, [id])).changes === 1

// POST /auth/reset { token, password } — nouveau mot de passe ; déconnecte tous les appareils
const reset = async (req, res) => {
  const password = req.body?.password
  if (!isValidPassword(password)) return res.status(400).json({ error: 'Mot de passe trop court (6 caractères minimum)' })
  try {
    const row = await findValid(req.body?.token, 'reset')
    if (!row || !(await consume(row.id))) return res.status(400).json({ error: 'Ce lien est invalide ou a expiré. Refais une demande.' })
    // Avoir reçu le lien prouve qu'on possède l'adresse : l'email devient vérifié
    await run(
      'UPDATE users SET password = ?, password_set = 1, email_verified = 1, token_version = token_version + 1 WHERE id = ?',
      [await hashPassword(password), row.user_id]
    )
    await run('DELETE FROM push_subscriptions WHERE user_id = ?', [row.user_id])
    await run(`DELETE FROM email_tokens WHERE user_id = ? AND purpose = 'reset' AND used_at IS NULL`, [row.user_id])
    res.json({ ok: true })
  } catch (err) {
    console.error('Erreur réinitialisation :', err.message)
    res.status(500).json({ error: 'Erreur serveur' })
  }
}

// POST /auth/verify { token } — confirme l'adresse email (le lien marche même sans être connecté)
const verify = async (req, res) => {
  try {
    const row = await findValid(req.body?.token, 'verify')
    if (!row) return res.status(400).json({ error: 'Ce lien est invalide ou a expiré. Demande un nouveau mail depuis ton profil.' })
    const user = await get('SELECT email FROM users WHERE id = ?', [row.user_id])
    if (!user || user.email.toLowerCase() !== row.email.toLowerCase()) return res.status(400).json({ error: 'Ce lien est invalide ou a expiré.' })
    if (!(await consume(row.id))) return res.status(400).json({ error: 'Ce lien a déjà été utilisé.' })
    await run('UPDATE users SET email_verified = 1 WHERE id = ?', [row.user_id])
    res.json({ ok: true })
  } catch (err) {
    console.error('Erreur confirmation email :', err.message)
    res.status(500).json({ error: 'Erreur serveur' })
  }
}

// POST /auth/resend-verification (connecté) — renvoie le mail de confirmation
const resendVerification = async (req, res) => {
  if (!mailer.enabled()) return notEnabled(res)
  try {
    const user = await get('SELECT id, username, email, email_verified FROM users WHERE id = ?', [req.user.id])
    if (!user) return res.status(404).json({ error: 'Compte introuvable' })
    if (user.email_verified) return res.json({ ok: true, already: true })
    if (await recentToken(user.id, 'verify')) return res.status(429).json({ error: 'Un mail vient d\'être envoyé : patiente une minute avant de le renvoyer' })
    await sendVerification(user)
    res.json({ ok: true })
  } catch (err) {
    console.error('Erreur renvoi du mail de confirmation :', err.message)
    res.status(502).json({ error: "Le mail n'a pas pu être envoyé, réessaie plus tard" })
  }
}

module.exports = { forgot, reset, verify, resendVerification, sendVerificationQuietly }
