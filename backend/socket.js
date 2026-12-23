const { identify } = require('./auth/identity')
const { isMember, getConversationIds } = require('./services/membership')
const { createMessage } = require('./services/messages')
const { convRoom, userRoom } = require('./services/rooms')
const { parseId } = require('./services/validate')
const { createSocketLimiter } = require('./middleware/rateLimit')
const presence = require('./services/presence')
const { notifyNewMessage } = require('./services/notify')
const { run, get, all } = require('./services/db')

// Répond au client si il a fourni un callback d'acquittement
const reply = (ack, payload) => {
  if (typeof ack === 'function') ack(payload)
}

// Ids des utilisateurs qui partagent au moins une conversation avec userId
const getCoMemberIds = async (userId) => {
  const rows = await all(
    `SELECT DISTINCT cm2.user_id AS id
     FROM conversation_members cm1
     JOIN conversation_members cm2 ON cm2.conversation_id = cm1.conversation_id
     WHERE cm1.user_id = ? AND cm2.user_id != ?`,
    [userId, userId]
  )
  return rows.map(r => r.id)
}

// Partie 1 : Init
const initSocket = (server, { corsOrigins = [] } = {}) => {
  const io = require('socket.io')(server, {
    // Même logique que l'API : pas de CORS par défaut (même origine), sinon liste explicite
    cors: corsOrigins.length > 0 ? { origin: corsOrigins } : undefined,
    maxHttpBufferSize: 1e5 // 100 Ko max par événement
  })

  // Au démarrage, personne n'est connecté (le serveur a pu être coupé brutalement)
  run('UPDATE users SET is_online = 0').catch(() => {})

  // Sessions révoquées (mot de passe réinitialisé depuis le serveur, compte supprimé…) : les connexions déjà ouvertes
  // sont fermées au plus tard à la prochaine vérification. Les nouvelles connexions sont contrôlées à l'entrée.
  const checkSessions = async () => {
    try {
      const sockets = await io.fetchSockets()
      if (sockets.length === 0) return
      const ids = [...new Set(sockets.map(s => s.user.id))]
      const rows = await all(`SELECT id, token_version FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
      const versions = new Map(rows.map(r => [r.id, r.token_version]))
      sockets.forEach(s => { if (versions.get(s.user.id) !== s.user.tv) s.disconnect(true) })
    } catch (err) {
      console.error('Erreur vérification des sessions:', err.message)
    }
  }
  setInterval(checkSessions, Number(process.env.SESSION_CHECK_MS) || 30 * 1000).unref()

  // Partie 2 : Middleware auth : vérification avant la connexion permanente
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token
    try {
      socket.user = await identify(token)
      next()
    } catch (err) {
      next(new Error('Token invalide'))
    }
  })

  // Diffuse un changement de présence aux utilisateurs qui partagent une conversation avec userId
  const broadcastPresence = async (userId, online, lastSeen = null) => {
    const conversationIds = await getConversationIds(userId)
    if (conversationIds.length === 0) return
    io.to(conversationIds.map(convRoom)).emit('presence', { userId, online, last_seen: lastSeen })
  }

  // Partie 3 : connexion permanente
  io.on('connection', (socket) => {
    const me = socket.user

    // On rejoint ses rooms de façon asynchrone ; les handlers ci-dessous l'attendent avant d'agir.
    // (Ils sont enregistrés tout de suite : un événement émis juste après la connexion n'est pas perdu.)
    const ready = (async () => {
      socket.join(userRoom(me.id))
      // Rejoindre automatiquement les rooms de TOUTES ses conversations
      // (marche aussi après une reconnexion, sans rien demander au client)
      const conversationIds = await getConversationIds(me.id)
      conversationIds.forEach(id => socket.join(convRoom(id)))

      // État de présence initial : qui, parmi mes contacts, est en ligne ?
      const online = (await getCoMemberIds(me.id)).filter(presence.isOnline)
      socket.emit('presence_snapshot', { online })

      if (presence.connect(me.id)) {
        await run('UPDATE users SET is_online = 1 WHERE id = ?', [me.id])
        await broadcastPresence(me.id, true)
      }
    })().catch(err => console.error('Erreur initialisation du socket:', err.message))

    console.log(`${me.username} connecté`)

    // Partie 4 : Rejoindre une conversation (uniquement si membre)
    socket.on('join_conversation', async (conversationId, ack) => {
      const id = parseId(conversationId)
      if (!id) return reply(ack, { ok: false, error: 'Conversation invalide' })

      try {
        if (!(await isMember(id, me.id))) {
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
      await ready
      try {
        const { message, duplicate } = await createMessage({
          conversationId: data?.conversationId,
          senderId: me.id,
          content: data?.content,
          replyTo: data?.replyTo,
          clientId: data?.clientId,
          attachmentId: data?.attachmentId,
          gif: data?.gif
        })
        // Diffusé à tous les membres connectés de la conv (sauf renvoi d'un message déjà enregistré)
        if (!duplicate) {
          io.to(convRoom(message.conversationId)).emit('new_message', message)
          notifyNewMessage(io, message)
        }
        reply(ack, { ok: true, message })
      } catch (err) {
        if (!err.status) console.error('Erreur send_message:', err)
        reply(ack, { ok: false, error: err.status ? err.message : 'Erreur serveur' })
      }
    })

    // "X est en train d'écrire…" : simple relais, rien n'est stocké.
    // L'appartenance à la conversation se vérifie via les rooms (rejointes uniquement par les membres).
    const peutSignalerFrappe = createSocketLimiter(40, 10 * 1000)
    socket.on('typing', async (data) => {
      if (!peutSignalerFrappe()) return
      await ready
      const conversationId = parseId(data?.conversationId)
      if (!conversationId || !socket.rooms.has(convRoom(conversationId))) return
      socket.to(convRoom(conversationId)).emit('typing', {
        conversationId,
        userId: me.id,
        username: me.username,
        isTyping: data?.isTyping !== false
      })
    })

    // L'appli dit si elle est visible : une appli en arrière-plan reçoit des notifications push
    socket.on('visibility', (visible) => { socket.data.visible = visible === true })

    // Partie 6 : Déconnexion
    socket.on('disconnect', async () => {
      console.log(`${me.username} déconnecté 🔴`)
      await ready
      if (presence.disconnect(me.id)) {
        try {
          await run("UPDATE users SET is_online = 0, last_seen = CURRENT_TIMESTAMP WHERE id = ?", [me.id])
          const row = await get('SELECT last_seen FROM users WHERE id = ?', [me.id])
          await broadcastPresence(me.id, false, row?.last_seen)
        } catch (err) {
          console.error('Erreur présence (déconnexion):', err.message)
        }
      }
    })
  })
  return io
}

module.exports = initSocket
