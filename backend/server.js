require('dotenv').config()
const express = require('express')
const cors = require('cors')
const { register, login } = require('./auth/auth')
const authMiddleware = require('./auth/middleware')
const usersRoutes = require('./routes/users')
const conversationsRoutes = require('./routes/conversations')
const messagesRoutes = require('./routes/messages')
const http = require('http')
const initSocket = require('./socket')

const app = express()
const PORT = process.env.PORT || 3000

// Middlewares
app.use(cors())
app.use(express.json())

// Route de test
app.get('/', (req, res) => {
  res.json({ message: 'Serveur Koroba-Chat opérationnel' })
})

// Routes auth
app.post('/auth/register', register)
app.post('/auth/login', login)

// Routes users
app.use('/users', authMiddleware, usersRoutes)
// Routes conversation
app.use('/conversations', authMiddleware, conversationsRoutes)
// Routes messages
app.use('/messages', authMiddleware, messagesRoutes)

// Erreurs (ex: JSON invalide) : toujours répondre en JSON, jamais en page HTML
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON invalide' })
  }
  console.error(err)
  res.status(500).json({ error: 'Erreur serveur' })
})

// Lancer le serveur avec WebSocket + Rend io accessible dans les routes
const server = http.createServer(app)
const io = initSocket(server)
app.set('io', io)

server.listen(PORT, () => {
  console.log(`Serveur lancé sur http://localhost:${PORT}`)
})
