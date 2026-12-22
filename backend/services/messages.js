const { run, get } = require('./db')
const { isMember } = require('./membership')
const { cleanMessage, parseId } = require('./validate')

// Erreur avec un code HTTP, réutilisable par REST et socket
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Point d'entrée UNIQUE pour créer un message (REST et WebSocket passent par là) :
// valide, vérifie l'appartenance, enregistre le message,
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

  // Envoyer un message = avoir tout lu jusque-là dans cette conversation
  await run(
    'UPDATE conversation_members SET last_read_message_id = MAX(last_read_message_id, ?) WHERE conversation_id = ? AND user_id = ?',
    [inserted.lastID, convId, senderId]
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
    type: 'text',
    sender_id: row.sender_id,
    username: row.username, // lu en base : reste juste si le user change de pseudo
    content: row.content,
    created_at: row.created_at
  }
}

// Message système ("Alice a ajouté Bob") : enregistré dans l'historique, mais ni "non lu" ni modifiable.
// L'appelant a déjà vérifié les droits.
const createSystemMessage = async ({ conversationId, actorId, content }) => {
  const inserted = await run(
    "INSERT INTO messages (conversation_id, sender_id, content, type) VALUES (?, ?, ?, 'system')",
    [conversationId, actorId, content]
  )
  const row = await get(
    `SELECT messages.id, messages.sender_id, messages.content, messages.created_at, users.username
     FROM messages JOIN users ON messages.sender_id = users.id WHERE messages.id = ?`,
    [inserted.lastID]
  )
  return {
    id: row.id, conversationId, type: 'system', sender_id: row.sender_id,
    username: row.username, content: row.content, created_at: row.created_at
  }
}

module.exports = { createMessage, createSystemMessage, HttpError }
