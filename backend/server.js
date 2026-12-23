require('dotenv').config()
const db = require('./database')
const express = require('express')
const cors = require('cors')
const helmet = require('helmet')
const { register, login } = require('./auth/auth')
const { config: authConfig, googleLogin, googleRedirect } = require('./auth/google')
const authMiddleware = require('./auth/middleware')
const { forgot, reset, verify, resendVerification } = require('./auth/email')
const mailer = require('./services/mailer')
const usersRoutes = require('./routes/users')
const conversationsRoutes = require('./routes/conversations')
const membersRoutes = require('./routes/members')
const searchRoutes = require('./routes/search')
const messagesRoutes = require('./routes/messages')
const pushRoutes = require('./routes/push')
const attachmentsRoutes = require('./routes/attachments')
const gifsRoutes = require('./routes/gifs')
const moderationRoutes = require('./routes/moderation')
const legalRoutes = require('./routes/legal')
const { startRetention } = require('./services/retention')
const { startCleanup } = require('./services/attachments')
const http = require('http')
const initSocket = require('./socket')
const { apiLimiter, loginLimiter, googleLimiter, registerLimiter, passwordLimiter, forgotLimiter } = require('./middleware/rateLimit')

const app = express()
const PORT = process.env.PORT || 3000
const HOST = process.env.HOST // ex: 127.0.0.1 en production (derrière Caddy) ; vide = toutes les interfaces

// Derrière un reverse proxy (Caddy), TRUST_PROXY=1 permet de voir la vraie IP du visiteur
// (nécessaire pour que la limitation de débit ne compte pas tout le monde comme une seule IP)
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY
  app.set('trust proxy', /^\d+$/.test(v) ? Number(v) : v === 'true' ? true : v)
}

// Origines autorisées en CORS (liste séparée par des virgules).
// Vide = aucune : le frontend est servi sur la même origine que l'API (proxy Vite / Caddy), donc rien à autoriser.
const CORS_ORIGINS = (process.env.CORS_ORIGIN || '').split(',').map(o => o.trim()).filter(Boolean)

// Middlewares
app.use(helmet())
if (CORS_ORIGINS.length > 0) app.use(cors({ origin: CORS_ORIGINS }))
app.use(express.json({ limit: '20kb' }))
app.use(apiLimiter)

// Route de test
app.get('/', (req, res) => {
  res.json({ message: 'Serveur Koroba-Chat opérationnel' })
})

// Routes auth
const inscriptionsOuvertes = (req, res, next) => {
  if (process.env.ALLOW_REGISTRATION === 'false') {
    return res.status(403).json({ error: 'Les inscriptions sont fermées' })
  }
  next()
}
app.post('/auth/register', inscriptionsOuvertes, registerLimiter, register)
app.post('/auth/login', loginLimiter, login)
app.get('/auth/config', authConfig)
app.post('/auth/forgot', forgotLimiter, forgot)
app.post('/auth/reset', passwordLimiter, reset)
app.post('/auth/verify', passwordLimiter, verify)
app.post('/auth/resend-verification', authMiddleware, resendVerification)
app.post('/auth/google', googleLimiter, googleLogin)
app.post('/auth/google/redirect', express.urlencoded({ extended: false, limit: '10kb' }), googleLimiter, googleRedirect)

// Routes users
app.use('/users', authMiddleware, usersRoutes)
// Routes conversation
app.use('/conversations/:id/members', authMiddleware, membersRoutes)
app.use('/conversations', authMiddleware, conversationsRoutes)
// Routes messages
app.use('/messages', authMiddleware, messagesRoutes)
// Routes notifications push
app.use('/push', authMiddleware, pushRoutes)
app.use('/attachments', authMiddleware, attachmentsRoutes)
app.use('/gifs', authMiddleware, gifsRoutes)
app.use('/legal', legalRoutes) // pages publiques : confidentialité, support
app.use('/blocks', authMiddleware, moderationRoutes.blocks)
app.use('/reports', authMiddleware, moderationRoutes.reports)
// Routes recherche
app.use('/search', authMiddleware, searchRoutes)

// Erreurs (ex: JSON invalide) : toujours répondre en JSON, jamais en page HTML
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalide' })
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Fichier trop lourd' })
  }
  console.error(err)
  res.status(500).json({ error: 'Erreur serveur' })
})

// Lancer le serveur avec WebSocket + Rend io accessible dans les routes
const server = http.createServer(app)
const io = initSocket(server, { corsOrigins: CORS_ORIGINS })
app.set('io', io)

// On n'accepte du trafic qu'une fois la base prête (tables + migrations appliquées)
db.ready
  .then(() => {
    server.listen(PORT, HOST, () => {
      console.log(`Serveur lancé sur http://${HOST || 'localhost'}:${PORT}`)
      console.log(mailer.describe())
      startRetention()
      startCleanup() // photos : quota et envois abandonnés
    })
  })
  .catch((err) => {
    console.error('Impossible de préparer la base de données :', err.message)
    process.exit(1)
  })
