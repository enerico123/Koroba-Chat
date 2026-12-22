const { run, get, all } = require('./db')
const { isMember } = require('./membership')
const { parseId } = require('./validate')

const MAX_EMOJIS_PER_MESSAGE = 20

// Un seul emoji (avec variantes : teint, séquences ZWJ, drapeaux). Rien d'autre : pas de texte déguisé.
const EMOJI_RE = /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*)$/u

const cleanEmoji = (value) =>
  typeof value === 'string' && value.length <= 32 && EMOJI_RE.test(value) ? value : null

// Réactions de plusieurs messages d'un coup : Map(messageId -> [{ emoji, user_ids }])
const getReactions = async (messageIds) => {
  const result = new Map()
  if (messageIds.length === 0) return result
  const rows = await all(
    `SELECT message_id, emoji, user_id FROM message_reactions
     WHERE message_id IN (${messageIds.map(() => '?').join(',')})
     ORDER BY created_at, rowid`,
    messageIds
  )
  for (const r of rows) {
    const list = result.get(r.message_id) || []
    let entry = list.find(e => e.emoji === r.emoji)
    if (!entry) list.push((entry = { emoji: r.emoji, user_ids: [] }))
    entry.user_ids.push(r.user_id)
    result.set(r.message_id, list)
  }
  return result
}

class ReactionError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Pose la réaction si elle n'existe pas, la retire sinon. Renvoie l'état complet des réactions du message.
const toggleReaction = async ({ messageId, userId, emoji }) => {
  const id = parseId(messageId)
  if (!id) throw new ReactionError(400, 'Message invalide')
  const clean = cleanEmoji(emoji)
  if (!clean) throw new ReactionError(400, 'Emoji invalide')

  const message = await get('SELECT id, conversation_id, type, is_deleted FROM messages WHERE id = ?', [id])
  // 404 aussi quand je ne suis pas dans la conversation : on ne révèle rien
  if (!message || !(await isMember(message.conversation_id, userId))) throw new ReactionError(404, 'Message introuvable')
  if (message.is_deleted || message.type === 'system') throw new ReactionError(400, 'Impossible de réagir à ce message')

  const existing = await get(
    'SELECT 1 AS ok FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?',
    [id, userId, clean]
  )
  if (existing) {
    await run('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', [id, userId, clean])
  } else {
    const { n } = await get('SELECT COUNT(DISTINCT emoji) AS n FROM message_reactions WHERE message_id = ?', [id])
    const alreadyUsed = await get('SELECT 1 AS ok FROM message_reactions WHERE message_id = ? AND emoji = ?', [id, clean])
    if (!alreadyUsed && n >= MAX_EMOJIS_PER_MESSAGE) throw new ReactionError(400, 'Trop de réactions différentes sur ce message')
    await run('INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)', [id, userId, clean])
  }

  return {
    messageId: id,
    conversationId: message.conversation_id,
    reactions: (await getReactions([id])).get(id) || []
  }
}

module.exports = { toggleReaction, getReactions, cleanEmoji, ReactionError }
