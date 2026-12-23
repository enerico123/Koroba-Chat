const crypto = require('crypto')
const { run, get, all } = require('./db')
const { hashPassword } = require('../auth/hash')
const { convRoom, userRoom, disconnectMember } = require('./rooms')
const { createSystemMessage } = require('./messages')
const { deleteConversation } = require('./conversations')
const { expireForUser } = require('./attachments')

const ghostName = (userId) => `Ancien membre #${userId}`

// Annonce dans un groupe (message système + rafraîchissement des clients)
const announce = async (io, conversationId, actorId, content) => {
  const message = await createSystemMessage({ conversationId, actorId, content })
  io.to(convRoom(conversationId)).emit('new_message', message)
  io.to(convRoom(conversationId)).emit('conversation_updated', { conversationId })
}

// Supprime un compte. L'ordre compte : tout ce qui est effaçable l'est AVANT de rendre le compte inutilisable,
// de sorte qu'un échec en route laisse la personne libre de réessayer.
//   - ses messages deviennent « supprimés » (contenu effacé), ses photos et ses réactions disparaissent
//   - elle quitte tous ses groupes (un admin partant est remplacé ; un groupe vide disparaît)
//   - ses discussions privées restent chez l'autre personne, sous le nom « Ancien membre #N »
//   - pseudo et email sont libérés (on pourra se réinscrire avec)
const deleteAccount = async (io, userId) => {
  const ghost = ghostName(userId)

  await run("UPDATE messages SET is_deleted = 1, content = '', gif = NULL WHERE sender_id = ? AND type != 'system'", [userId])
  await run('DELETE FROM message_reactions WHERE user_id = ?', [userId])
  await expireForUser(userId)
  await run('DELETE FROM push_subscriptions WHERE user_id = ?', [userId])
  await run('DELETE FROM email_tokens WHERE user_id = ?', [userId])
  await run('DELETE FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?', [userId, userId])

  const groups = await all(
    `SELECT cm.conversation_id AS id FROM conversation_members cm
     JOIN conversations c ON c.id = cm.conversation_id WHERE cm.user_id = ? AND c.is_group = 1`,
    [userId]
  )
  for (const { id } of groups) {
    await run('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [id, userId])
    disconnectMember(io, userId, id)
    const remaining = await all(
      'SELECT user_id, is_admin FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at, user_id', [id]
    )
    if (remaining.length === 0) { await deleteConversation(id); continue } // le dernier part : le groupe disparaît
    await announce(io, id, userId, `${ghost} a quitté le groupe`)
    if (!remaining.some((m) => m.is_admin)) {
      const heir = remaining[0]
      await run('UPDATE conversation_members SET is_admin = 1 WHERE conversation_id = ? AND user_id = ?', [id, heir.user_id])
      const heirUser = await get('SELECT username FROM users WHERE id = ?', [heir.user_id])
      await announce(io, id, heir.user_id, `${heirUser.username} est maintenant admin`)
    }
  }

  // Les discussions privées : on prévient l'autre personne du nouveau nom
  const dmRooms = (await all(
    `SELECT cm.conversation_id AS id FROM conversation_members cm
     JOIN conversations c ON c.id = cm.conversation_id WHERE cm.user_id = ? AND c.is_group = 0`,
    [userId]
  )).map((r) => convRoom(r.id))

  const unusable = await hashPassword(crypto.randomBytes(32).toString('hex'))
  await run(
    `UPDATE users SET username = ?, email = ?, password = ?, password_set = 0, google_sub = NULL, email_verified = 0,
            avatar = NULL, is_online = 0, token_version = token_version + 1, deleted_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [ghost, `deleted-${userId}@koroba.invalid`, unusable, userId]
  )

  if (dmRooms.length) io.to(dmRooms).emit('profile_updated', { userId, username: ghost })
  io.in(userRoom(userId)).disconnectSockets(true)
}

module.exports = { deleteAccount, ghostName }
