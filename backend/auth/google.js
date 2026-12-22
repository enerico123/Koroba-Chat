// Connexion avec Google (Google Identity Services) : le navigateur obtient un jeton signé par Google,
// le serveur le vérifie (signature, expiration, audience = notre GOOGLE_CLIENT_ID) puis ouvre une session.
// Aucun secret client n'est nécessaire pour cette méthode.
const crypto = require('crypto')
const { OAuth2Client } = require('google-auth-library')
const { run, get } = require('../services/db')
const { hashPassword } = require('./hash')
const { generateToken } = require('./jwt')
const { cleanUsername } = require('../services/validate')

const clientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim()
const mailer = require('../services/mailer')
let client = null

// GET /auth/config — le frontend sait ainsi s'il doit afficher le bouton Google et le lien « Mot de passe oublié »
const config = (req, res) => {
  res.json({ googleClientId: clientId() || null, emailEnabled: mailer.enabled() })
}

// Pseudo libre construit à partir du nom Google (ou du début de l'email) : "Enrico", "Enrico2", "Enrico3"…
const freeUsername = async (payload) => {
  const base = cleanUsername((payload.name || '').trim().slice(0, 15))
    || cleanUsername((payload.email || '').split('@')[0].trim().slice(0, 15))
    || 'membre'
  for (let i = 1; i < 1000; i++) {
    const suffix = i === 1 ? '' : String(i)
    const candidate = base.slice(0, 15 - suffix.length) + suffix
    if (!(await get('SELECT id FROM users WHERE LOWER(username) = LOWER(?)', [candidate]))) return candidate
  }
  return `membre${crypto.randomInt(1e6)}`
}

// Vérifie le jeton Google et renvoie { status, body } (body = session ou { error })
const authenticate = async (credential) => {
  const id = clientId()
  if (!id) return { status: 404, body: { error: 'Connexion Google non configurée' } }
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) {
    return { status: 400, body: { error: 'Jeton Google invalide' } }
  }

  let payload
  try {
    client = client || new OAuth2Client()
    const ticket = await client.verifyIdToken({ idToken: credential, audience: id })
    payload = ticket.getPayload()
  } catch {
    return { status: 401, body: { error: 'Connexion Google refusée' } }
  }
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    return { status: 401, body: { error: "L'adresse email de ce compte Google n'est pas vérifiée" } }
  }

  try {
    const email = payload.email.toLowerCase()
    // 1. Déjà connu par son identifiant Google ; 2. sinon compte existant avec le même email (vérifié par Google) → on le relie
    let user = await get('SELECT id, username, token_version FROM users WHERE google_sub = ?', [payload.sub])
    if (!user) {
      user = await get('SELECT id, username, google_sub, token_version, email_verified FROM users WHERE LOWER(email) = ?', [email])
      if (user && user.google_sub && user.google_sub !== payload.sub) {
        return { status: 403, body: { error: 'Cet email est déjà relié à un autre compte Google' } }
      }
      if (user && user.email_verified) {
        await run('UPDATE users SET google_sub = ? WHERE id = ?', [payload.sub, user.id])
      } else if (user) {
        // Compte créé à la main avec cet email, jamais confirmé : Google prouve que l'adresse est à cette personne.
        // L'éventuel mot de passe choisi à l'inscription (peut-être par quelqu'un d'autre) est neutralisé et ses sessions coupées.
        const unusable = await hashPassword(crypto.randomBytes(32).toString('hex'))
        await run(
          'UPDATE users SET google_sub = ?, email_verified = 1, password = ?, password_set = 0, token_version = token_version + 1 WHERE id = ?',
          [payload.sub, unusable, user.id]
        )
        user.token_version += 1
      }
    }

    // 3. Nouveau compte (sauf si les inscriptions sont fermées)
    if (!user) {
      if (process.env.ALLOW_REGISTRATION === 'false') {
        return { status: 403, body: { error: 'Les inscriptions sont fermées' } }
      }
      const unusable = await hashPassword(crypto.randomBytes(32).toString('hex')) // personne ne connaît ce mot de passe
      for (let attempt = 0; attempt < 5 && !user; attempt++) {
        const username = await freeUsername(payload)
        try {
          const r = await run(
            'INSERT INTO users (username, email, password, google_sub, password_set, email_verified) VALUES (?, ?, ?, ?, 0, 1)',
            [username, email, unusable, payload.sub]
          )
          user = { id: r.lastID, username, token_version: 0 }
        } catch (err) {
          if (err.code !== 'SQLITE_CONSTRAINT') throw err // pseudo pris entre-temps : on réessaie
          user = await get('SELECT id, username, token_version FROM users WHERE google_sub = ?', [payload.sub])
        }
      }
      if (!user) return { status: 500, body: { error: 'Erreur création compte' } }
    }

    const token = generateToken(user)
    return { status: 200, body: { token, userId: user.id, username: user.username } }
  } catch (err) {
    console.error('Erreur connexion Google :', err.message)
    return { status: 500, body: { error: 'Erreur serveur' } }
  }
}

// POST /auth/google { credential } — mode « popup » (le navigateur nous envoie le jeton en JSON)
const googleLogin = async (req, res) => {
  const { status, body } = await authenticate(req.body?.credential)
  res.status(status).json(body)
}

// POST /auth/google/redirect — mode « redirection » (appli installée sur iPhone : les popups y sont fragiles).
// Google renvoie le navigateur ici avec un formulaire (credential + g_csrf_token) ; le cookie g_csrf_token doit
// correspondre au champ du formulaire (protection contre les envois forgés). On renvoie ensuite vers l'appli.
const googleRedirect = async (req, res) => {
  const cookie = /(?:^|;\s*)g_csrf_token=([^;]+)/.exec(req.headers.cookie || '')?.[1]
  if (!cookie || cookie !== req.body?.g_csrf_token) return res.redirect(303, '/?google_error=csrf')
  const { status, body } = await authenticate(req.body?.credential)
  if (status !== 200) return res.redirect(303, '/?google_error=' + encodeURIComponent(body.error))
  // Dans le fragment (#) : jamais envoyé à un serveur ni gardé dans les journaux ; l'appli le lit puis l'efface
  res.redirect(303, '/#google=' + encodeURIComponent(body.token) + '.' + body.userId)
}

module.exports = { config, googleLogin, googleRedirect }
