const db = require('../database')
const { isMember, getMemberIds } = require('./membership')
const { cleanMessage, parseId } = require('./validate')

// Erreur avec un code HTTP, réutilisable par REST et socket
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const run = (sql, params) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      err ? reject(err) : resolve(this)
    })
  })

const get = (sql, params) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)))
  })

// Point d'entrée UNIQUE pour créer un message (REST et WebSocket passent par là) :
// valide, vérifie l'appartenance, enregistre le message + message_status,
// et renvoie le message tel qu'il doit être diffusé.
const createMessage = async ({ conversationId, senderId, content }) => {
  const convId = parseId(conversationId)
  if (!convId) throw new HttpError(400, 'Conversation invalide')

  const text = cleanMessage(content)
  if (!text) throw new HttpError(400, 'Message vide ou trop long')

  if (!(await isMember(convId, senderId))) {
    throw new HttpError(403, "Tu n'es pas membre de cette conversation")
  }

  const inserted = await run(
    'INSERT INTO messages (conversation_id, sender_id, content) VALUES (?, ?, ?)',
    [convId, senderId, text]
  )

  // Un statut par membre : lu pour l'expéditeur, non lu (seen_at NULL) pour les autres
  const members = await getMemberIds(convId)
  await Promise.all(
    members.map(userId =>
      run(
        'INSERT INTO message_status (message_id, user_id, seen_at) VALUES (?, ?, ?)',
        [inserted.lastID, userId, userId === senderId ? new Date().toISOString() : null]
      )
    )
  )

  const row = await get(
    `SELECT messages.id, messages.sender_id, messages.content, messages.created_at, users.username
     FROM messages JOIN users ON messages.sender_id = users.id
     WHERE messages.id = ?`,
    [inserted.lastID]
  )

  return {
    id: row.id,
    conversationId: convId,
    sender_id: row.sender_id,
    username: row.username, // lu en base : reste juste si le user change de pseudo
    content: row.content,
    created_at: row.created_at
  }
}

module.exports = { createMessage, HttpError }
