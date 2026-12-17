const { verifyToken } = require('./auth/jwt')
const { isMember, getConversationIds } = require('./services/membership')
const { createMessage } = require('./services/messages')
const { convRoom, userRoom } = require('./services/rooms')
const { parseId } = require('./services/validate')
const { createSocketLimiter } = require('./middleware/rateLimit')

// Répond au client si il a fourni un callback d'acquittement
const reply = (ack, payload) => {
  if (typeof ack === 'function') ack(payload)
}

// Partie 1 : Init
const initSocket = (server, { corsOrigins = [] } = {}) => {
  const io = require('socket.io')(server, {
    // Même logique que l'API : pas de CORS par défaut (même origine), sinon liste explicite
    cors: corsOrigins.length > 0 ? { origin: corsOrigins } : undefined,
    maxHttpBufferSize: 1e5 // 100 Ko max par événement
  })

  // Partie 2 : Middleware auth : vérification avant la connexion permanente
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token
    try {
      socket.user = verifyToken(token)
      next()
    } catch (err) {
      next(new Error('Token invalide'))
    }
  })

  // Partie 3 : connexion permanente
  io.on('connection', async (socket) => {
    // Rejoindre sa room personnelle
    socket.join(userRoom(socket.user.id))

    // Rejoindre automatiquement les rooms de TOUTES ses conversations
    // (marche aussi après une reconnexion, sans rien demander au client)
    try {
      const conversationIds = await getConversationIds(socket.user.id)
      conversationIds.forEach(id => socket.join(convRoom(id)))
    } catch (err) {
      console.error('Erreur chargement des conversations du socket:', err.message)
    }
    console.log(`${socket.user.username} connecté`)

    // Partie 4 : Rejoindre une conversation (uniquement si membre)
    socket.on('join_conversation', async (conversationId, ack) => {
      const id = parseId(conversationId)
      if (!id) return reply(ack, { ok: false, error: 'Conversation invalide' })

      try {
        if (!(await isMember(id, socket.user.id))) {
          return reply(ack, { ok: false, error: "Tu n'es pas membre de cette conversation" })
        }
        socket.join(convRoom(id))
        reply(ack, { ok: true })
      } catch (err) {
        reply(ack, { ok: false, error: 'Erreur serveur' })
      }
    })

    // Partie 5 : Envoyer un message
    const peutEnvoyer = createSocketLimiter()
    socket.on('send_message', async (data, ack) => {
      if (!peutEnvoyer()) return reply(ack, { ok: false, error: 'Trop de messages, ralentis un peu' })
      try {
        const message = await createMessage({
          conversationId: data?.conversationId,
          senderId: socket.user.id,
          content: data?.content
        })
        // Diffusé à tous les membres connectés de la conv
        io.to(convRoom(message.conversationId)).emit('new_message', message)
        reply(ack, { ok: true, message })
      } catch (err) {
        if (!err.status) console.error('Erreur send_message:', err)
        reply(ack, { ok: false, error: err.status ? err.message : 'Erreur serveur' })
      }
    })

    // Partie 6 : Déconnexion
    socket.on('disconnect', () => {
      console.log(`${socket.user.username} déconnecté 🔴`)
    })
  })
  return io
}

module.exports = initSocket
