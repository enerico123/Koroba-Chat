// Décide qui prévenir (push) quand un message arrive.
const { all } = require('./db')
const { userRoom } = require('./rooms')
const { sendToUsers } = require('./push')

const clip = (text, n) => (text.length > n ? text.slice(0, n - 1) + '…' : text)

// Un utilisateur qui a l'appli ouverte ET visible voit déjà le message : inutile de le notifier.
const isLooking = async (io, userId) => {
  const sockets = await io.in(userRoom(userId)).fetchSockets()
  return sockets.some(s => s.data.visible === true)
}

const notifyNewMessage = async (io, message) => {
  try {
    if (message.type === 'system') return
    const [conv] = await all(
      `SELECT c.id, c.name, c.is_group FROM conversations c WHERE c.id = ?`, [message.conversationId]
    )
    if (!conv) return
    const members = await all(
      `SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id != ? AND muted = 0
         AND user_id NOT IN (SELECT blocker_id FROM user_blocks WHERE blocked_id = ?)`,
      [conv.id, message.sender_id, message.sender_id]
    )
    const targets = []
    for (const { user_id } of members) {
      if (!(await isLooking(io, user_id))) targets.push(user_id)
    }
    if (targets.length === 0) return

    const text = clip(message.content || '', 140)
    const body = message.attachment ? `📷 ${text || 'Photo'}` : message.gif ? 'GIF' : message.voice ? '🎤 Message vocal' : text
    await sendToUsers(targets, {
      title: conv.is_group ? (conv.name || 'Groupe') : message.username,
      body: conv.is_group ? `${message.username} : ${body}` : body,
      conversationId: conv.id,
      messageId: message.id
    })
  } catch (err) {
    console.error('Erreur notification :', err.message)
  }
}

module.exports = { notifyNewMessage }
