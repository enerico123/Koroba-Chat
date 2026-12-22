const { rateLimit } = require('express-rate-limit')

// Lit un nombre dans l'environnement, avec une valeur par défaut
const num = (value, fallback) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

const options = (windowMs, limit, error) => ({
  windowMs,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error }
})

// Limite générale de l'API : par défaut 300 requêtes / minute / IP
const apiLimiter = rateLimit(
  options(60 * 1000, num(process.env.API_RATE_MAX, 300), 'Trop de requêtes, réessaie dans un instant')
)

// Connexion : seuls les ÉCHECS comptent (10 / 15 min / IP) → bloque le test de mots de passe en boucle
const loginLimiter = rateLimit({
  ...options(15 * 60 * 1000, num(process.env.LOGIN_RATE_MAX, 10), 'Trop de tentatives de connexion, réessaie dans 15 minutes'),
  skipSuccessfulRequests: true
})

// Connexion Google : seuls les jetons refusés comptent (30 / 15 min / IP)
const googleLimiter = rateLimit({
  ...options(15 * 60 * 1000, num(process.env.GOOGLE_RATE_MAX, 30), 'Trop de tentatives, réessaie dans 15 minutes'),
  skipSuccessfulRequests: true
})

// Changement de mot de passe : seuls les ÉCHECS comptent (10 / 15 min / IP)
const passwordLimiter = rateLimit({
  ...options(15 * 60 * 1000, num(process.env.PASSWORD_RATE_MAX, 10), 'Trop de tentatives, réessaie dans 15 minutes'),
  skipSuccessfulRequests: true
})

// Mot de passe oublié : chaque demande compte (5 / 15 min / IP) → pas d'envoi de mails en rafale
const forgotLimiter = rateLimit(
  options(15 * 60 * 1000, num(process.env.FORGOT_RATE_MAX, 5), 'Trop de demandes, réessaie dans 15 minutes')
)

// Envoi de photos : 120 / 10 min / IP
const uploadLimiter = rateLimit(
  options(10 * 60 * 1000, num(process.env.UPLOAD_RATE_MAX, 120), 'Trop de photos envoyées, réessaie dans un instant')
)

// Inscription : 10 comptes / heure / IP
const registerLimiter = rateLimit(
  options(60 * 60 * 1000, num(process.env.REGISTER_RATE_MAX, 10), 'Trop d\'inscriptions depuis cette adresse, réessaie plus tard')
)

// Limiteur simple pour les messages WebSocket (par socket) : 20 messages / 10 secondes
const createSocketLimiter = (max = 20, windowMs = 10 * 1000) => {
  let times = []
  return () => {
    const now = Date.now()
    times = times.filter(t => now - t < windowMs)
    if (times.length >= max) return false
    times.push(now)
    return true
  }
}

module.exports = { apiLimiter, loginLimiter, googleLimiter, passwordLimiter, forgotLimiter, uploadLimiter, registerLimiter, createSocketLimiter }
