const { get, all, run } = require('./db')
const { avatarV } = require('./avatars')
const { removeForConversation } = require('./attachments')

// Colonnes communes : conversation + état du user courant (non lus, dernier message)
const SELECT_CONVERSATIONS = `
  SELECT c.id, c.name, c.is_group, c.created_by, c.created_at,
         cm.is_admin, cm.last_read_message_id, cm.muted,
         CASE WHEN c.avatar IS NULL THEN NULL ELSE c.avatar_v END AS avatar_v,
         (SELECT group_concat(user_id) FROM conversation_members WHERE conversation_id = c.id) AS member_ids,
         (SELECT COUNT(*) FROM messages m
            WHERE m.conversation_id = c.id AND m.id > cm.last_read_message_id
              AND m.sender_id != @me AND m.is_deleted = 0 AND m.type != 'system') AS unread_count,
         lm.id AS lm_id, substr(lm.content, 1, 140) AS lm_content, lm.created_at AS lm_created_at,
         (SELECT kind FROM attachments WHERE message_id = lm.id) AS lm_att, lm.gif IS NOT NULL AS lm_gif,
         lm.sender_id AS lm_sender_id, lm.is_deleted AS lm_deleted, lm.type AS lm_type, lu.username AS lm_username,
         ou.id AS ou_id, ou.username AS ou_username, ou.last_seen AS ou_last_seen, ${avatarV('ou')} AS ou_avatar_v
  FROM conversations c
  JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = @me
  LEFT JOIN messages lm ON lm.id = (SELECT MAX(id) FROM messages WHERE conversation_id = c.id)
  LEFT JOIN users lu ON lu.id = lm.sender_id
  LEFT JOIN conversation_members om ON om.conversation_id = c.id AND om.user_id != @me AND c.is_group = 0
  LEFT JOIN users ou ON ou.id = om.user_id
`

const shape = (row) => ({
  id: row.id,
  name: row.name,
  is_group: !!row.is_group,
  created_by: row.created_by,
  created_at: row.created_at,
  is_admin: !!row.is_admin,
  last_read_message_id: row.last_read_message_id,
  muted: !!row.muted,
  avatar_v: row.is_group ? row.avatar_v : null, // photo du groupe (les discussions privées montrent la photo de l'autre personne)
  unread_count: row.unread_count,
  // Discussion privée : l'autre personne (le nom de la conversation est alors son pseudo)
  other_user: row.ou_id ? { id: row.ou_id, username: row.ou_username, last_seen: row.ou_last_seen, avatar_v: row.ou_avatar_v } : null,
  member_ids: row.member_ids ? row.member_ids.split(',').map(Number) : [],
  last_message: row.lm_id
    ? {
        id: row.lm_id,
        sender_id: row.lm_sender_id,
        username: row.lm_username,
        content: row.lm_deleted ? null : row.lm_content,
        is_deleted: !!row.lm_deleted,
        has_attachment: row.lm_att === 'photo' && !row.lm_deleted,
        has_voice: row.lm_att === 'voice' && !row.lm_deleted,
        has_gif: !!row.lm_gif && !row.lm_deleted,
        type: row.lm_type,
        created_at: row.lm_created_at
      }
    : null
})

// Les paramètres nommés (@me) ne sont pas pratiques avec sqlite3 + sous-requêtes : on remplace par ?
const withMe = (sql, me, extra = []) => {
  const count = (sql.match(/@me/g) || []).length
  return { sql: sql.replace(/@me/g, '?'), params: [...Array(count).fill(me), ...extra] }
}

// Toutes les conversations d'un user, la plus récemment active en premier
const listConversations = async (userId) => {
  const { sql, params } = withMe(
    `${SELECT_CONVERSATIONS} ORDER BY COALESCE(lm.created_at, c.created_at) DESC, c.id DESC`,
    userId
  )
  return (await all(sql, params)).map(shape)
}

// Une conversation vue par un user (null s'il n'en est pas membre)
const getConversationFor = async (conversationId, userId) => {
  const { sql, params } = withMe(`${SELECT_CONVERSATIONS} WHERE c.id = ?`, userId, [conversationId])
  const row = await get(sql, params)
  return row ? shape(row) : null
}

// Avance le curseur de lecture (jamais en arrière, jamais au-delà du dernier message)
// Renvoie le nouveau curseur.
const markRead = async (conversationId, userId, upToMessageId = null) => {
  const latest = (await get('SELECT MAX(id) AS id FROM messages WHERE conversation_id = ?', [conversationId]))?.id || 0
  const target = upToMessageId ? Math.min(upToMessageId, latest) : latest
  await run(
    `UPDATE conversation_members
     SET last_read_message_id = MAX(last_read_message_id, ?)
     WHERE conversation_id = ? AND user_id = ?`,
    [target, conversationId, userId]
  )
  const row = await get(
    'SELECT last_read_message_id FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
    [conversationId, userId]
  )
  return row.last_read_message_id
}


// Supprime une conversation et tout ce qui en dépend
const deleteConversation = async (conversationId) => {
  await removeForConversation(conversationId) // les photos sur le disque aussi
  await run('DELETE FROM messages WHERE conversation_id = ?', [conversationId])
  await run('DELETE FROM conversation_members WHERE conversation_id = ?', [conversationId])
  await run('DELETE FROM conversations WHERE id = ?', [conversationId])
}

module.exports = { listConversations, getConversationFor, markRead, deleteConversation }
