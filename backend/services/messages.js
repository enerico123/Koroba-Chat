const { run, get, all } = require('./db')
const { isMember } = require('./membership')
const { cleanMessage, parseId } = require('./validate')
const { getReactions } = require('./reactions')
const { expireForMessage, shapeVoice } = require('./attachments')
const { isBlockedEitherWay } = require('./blocks')
const { cleanGif, parseGif } = require('./gifs')

// Colonnes d'un message + auteur + message cité (réponse)
const SELECT_MESSAGES = `
  SELECT m.id, m.conversation_id, m.sender_id, m.content, m.type, m.created_at, m.edited_at, m.is_deleted, m.client_id, m.gif,
         u.username, u.avatar_v AS u_avatar_v,
         r.id AS r_id, r.sender_id AS r_sender_id, ru.username AS r_username,
         substr(r.content, 1, 200) AS r_content, r.is_deleted AS r_deleted, r.type AS r_type,
         (SELECT kind FROM attachments WHERE message_id = r.id) AS r_att, r.gif IS NOT NULL AS r_gif,
         a.id AS a_id, a.width AS a_w, a.height AS a_h, a.available AS a_ok,
         a.kind AS a_kind, a.duration AS a_duration, a.peaks AS a_peaks
  FROM messages m
  JOIN users u ON u.id = m.sender_id
  LEFT JOIN messages r ON r.id = m.reply_to
  LEFT JOIN users ru ON ru.id = r.sender_id
  LEFT JOIN attachments a ON a.message_id = m.id
`

// Forme d'un message telle que la voient les clients (API REST et événements socket)
const shapeMessage = (row) => ({
  id: row.id,
  conversationId: row.conversation_id,
  type: row.type,
  client_id: row.client_id,
  sender_id: row.sender_id,
  username: row.username, // lu en base : reste juste si le user change de pseudo
  sender_avatar_v: row.u_avatar_v || null,
  content: row.is_deleted ? null : row.content,
  created_at: row.created_at,
  edited_at: row.edited_at,
  is_deleted: !!row.is_deleted,
  // Photo jointe : available = false quand elle a été supprimée (quota dépassé)
  attachment: row.a_id && row.a_kind === 'photo' && !row.is_deleted ? { id: row.a_id, width: row.a_w, height: row.a_h, available: !!row.a_ok } : null,
  voice: row.a_id && row.a_kind === 'voice' && !row.is_deleted
    ? shapeVoice({ id: row.a_id, duration: row.a_duration, peaks: row.a_peaks, available: row.a_ok })
    : null,
  gif: row.is_deleted ? null : parseGif(row.gif),
  reactions: [], // rempli par withReactions()
  reply_to: row.r_id
    ? {
        id: row.r_id,
        sender_id: row.r_sender_id,
        username: row.r_username,
        content: row.r_deleted ? null : row.r_content,
        is_deleted: !!row.r_deleted,
        has_attachment: row.r_att === 'photo',
        has_voice: row.r_att === 'voice',
        has_gif: !!row.r_gif
      }
    : null
})

// Ajoute les réactions à une liste de messages (une seule requête pour tous)
const withReactions = async (messages) => {
  const byMessage = await getReactions(messages.map(m => m.id))
  return messages.map(m => ({ ...m, reactions: byMessage.get(m.id) || [] }))
}

const getMessageById = async (id) => {
  const row = await get(`${SELECT_MESSAGES} WHERE m.id = ?`, [id])
  return row ? (await withReactions([shapeMessage(row)]))[0] : null
}

const DEFAULT_PAGE = 50
const MAX_PAGE = 100

// Une page de l'historique, du plus ancien au plus récent :
//   (rien)   → les derniers messages
//   before=X → les messages juste avant X (remonter l'historique)
//   after=X  → les messages juste après X (rattraper après une coupure, descendre depuis un résultat de recherche)
//   around=X → X au milieu (aller à un message précis)
// has_more_before / has_more_after disent s'il reste des messages de part et d'autre de la page.
const getMessagePage = async (conversationId, { limit, before, after, around } = {}) => {
  const size = Math.min(Math.max(parseInt(limit, 10) || DEFAULT_PAGE, 1), MAX_PAGE)
  const fetchRows = (where, params, order, n) =>
    all(`${SELECT_MESSAGES} WHERE m.conversation_id = ? AND ${where} ORDER BY m.id ${order} LIMIT ?`, [conversationId, ...params, n])

  let rows
  let hasMoreBefore
  let hasMoreAfter

  if (around) {
    if (!(await get('SELECT id FROM messages WHERE id = ? AND conversation_id = ?', [around, conversationId]))) {
      throw new HttpError(404, 'Message introuvable')
    }
    const half = Math.max(Math.floor(size / 2), 1)
    const older = await fetchRows('m.id < ?', [around], 'DESC', half + 1)
    const newer = await fetchRows('m.id >= ?', [around], 'ASC', half + 2)
    hasMoreBefore = older.length > half
    hasMoreAfter = newer.length > half + 1
    rows = [...older.slice(0, half).reverse(), ...newer.slice(0, half + 1)]
  } else if (after) {
    const newer = await fetchRows('m.id > ?', [after], 'ASC', size + 1)
    hasMoreBefore = true
    hasMoreAfter = newer.length > size
    rows = newer.slice(0, size)
  } else {
    const older = await fetchRows(before ? 'm.id < ?' : '1 = 1', before ? [before] : [], 'DESC', size + 1)
    hasMoreBefore = older.length > size
    hasMoreAfter = false
    rows = older.slice(0, size).reverse()
  }

  return {
    messages: await withReactions(rows.map(shapeMessage)),
    has_more_before: hasMoreBefore,
    has_more_after: hasMoreAfter
  }
}

// Erreur avec un code HTTP, réutilisable par REST et socket
class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

// Point d'entrée UNIQUE pour créer un message (REST et WebSocket passent par là) :
// valide, vérifie l'appartenance, enregistre le message,
// et renvoie { message, duplicate } : message tel qu'il doit être diffusé ; duplicate = true si ce message
// (même clientId du même auteur) avait déjà été enregistré (renvoi après une coupure) : il ne faut alors ni le rediffuser
// ni renotifier.
const CLIENT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/
const createMessage = async ({ conversationId, senderId, content, replyTo = null, clientId = null, attachmentId = null, gif = null }) => {
  const convId = parseId(conversationId)
  if (!convId) throw new HttpError(400, 'Conversation invalide')

  // Une photo peut partir sans texte
  const attId = attachmentId === null || attachmentId === undefined ? null : parseId(attachmentId)
  if (attachmentId !== null && attachmentId !== undefined && !attId) throw new HttpError(400, 'Fichier invalide')
  // Un GIF part toujours seul : ni texte, ni photo
  const gifData = gif === null || gif === undefined ? null : cleanGif(gif)
  if (gif !== null && gif !== undefined && !gifData) throw new HttpError(400, 'GIF invalide')
  const blank = content === null || content === undefined || (typeof content === 'string' && content.trim() === '')
  if (gifData && (attId || !blank)) throw new HttpError(400, 'Un GIF part seul, sans texte ni photo')
  const text = (attId || gifData) && blank ? '' : cleanMessage(content)
  if (text === null) throw new HttpError(400, 'Message vide ou trop long')

  if (!(await isMember(convId, senderId))) {
    throw new HttpError(403, "Tu n'es pas membre de cette conversation")
  }

  // Réponse : le message cité doit exister dans la MÊME conversation
  let replyId = null
  if (replyTo !== null && replyTo !== undefined) {
    replyId = parseId(replyTo)
    const quoted = replyId && await get('SELECT id FROM messages WHERE id = ? AND conversation_id = ?', [replyId, convId])
    if (!quoted) throw new HttpError(400, 'Message cité introuvable')
  }

  const cid = typeof clientId === 'string' && CLIENT_ID_RE.test(clientId) ? clientId : null
  if (cid) {
    const existing = await get('SELECT id FROM messages WHERE sender_id = ? AND client_id = ?', [senderId, cid])
    if (existing) return { message: await getMessageById(existing.id), duplicate: true }
  }

  // Discussion privée : plus de message si l'un des deux a bloqué l'autre
  const other = await get(
    `SELECT cm.user_id FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
     WHERE cm.conversation_id = ? AND c.is_group = 0 AND cm.user_id != ?`,
    [convId, senderId]
  )
  if (other && (await isBlockedEitherWay(senderId, other.user_id))) {
    throw new HttpError(403, "Tu ne peux pas envoyer de message dans cette discussion")
  }

  // La photo doit avoir été envoyée par moi, dans cette conversation, et ne pas être déjà utilisée ni supprimée
  if (attId) {
    const att = await get('SELECT conversation_id, uploader_id, message_id, available, kind FROM attachments WHERE id = ?', [attId])
    if (!att || att.uploader_id !== senderId || att.conversation_id !== convId || att.message_id || !att.available) {
      throw new HttpError(400, 'Fichier introuvable ou expiré : renvoie-le')
    }
    if (att.kind === 'voice' && !blank) throw new HttpError(400, 'Un vocal part seul, sans texte')
  }

  let inserted
  try {
    inserted = await run(
      'INSERT INTO messages (conversation_id, sender_id, content, reply_to, client_id, gif) VALUES (?, ?, ?, ?, ?, ?)',
      [convId, senderId, text, replyId, cid, gifData && JSON.stringify(gifData)]
    )
  } catch (err) {
    // Deux envois du même message en même temps : l'index unique a tranché, on renvoie celui qui a gagné
    if (cid && err.code === 'SQLITE_CONSTRAINT') {
      const winner = await get('SELECT id FROM messages WHERE sender_id = ? AND client_id = ?', [senderId, cid])
      if (winner) return { message: await getMessageById(winner.id), duplicate: true }
    }
    throw err
  }

  if (attId) {
    const linked = await run('UPDATE attachments SET message_id = ? WHERE id = ? AND message_id IS NULL', [inserted.lastID, attId])
    if (linked.changes === 0) { // la même photo a été utilisée par un autre envoi simultané
      await run('DELETE FROM messages WHERE id = ?', [inserted.lastID])
      throw new HttpError(400, 'Fichier déjà utilisé')
    }
  }

  // Envoyer un message = avoir tout lu jusque-là dans cette conversation
  await run(
    'UPDATE conversation_members SET last_read_message_id = MAX(last_read_message_id, ?) WHERE conversation_id = ? AND user_id = ?',
    [inserted.lastID, convId, senderId]
  )

  return { message: await getMessageById(inserted.lastID), duplicate: false }
}

// Message système ("Alice a ajouté Bob") : enregistré dans l'historique, mais ni "non lu" ni modifiable.
// L'appelant a déjà vérifié les droits.
const createSystemMessage = async ({ conversationId, actorId, content }) => {
  const inserted = await run(
    "INSERT INTO messages (conversation_id, sender_id, content, type) VALUES (?, ?, ?, 'system')",
    [conversationId, actorId, content]
  )
  return getMessageById(inserted.lastID)
}

// Charge un message modifiable/supprimable et vérifie que je suis toujours membre de sa conversation
const loadForChange = async (messageId, userId) => {
  const id = parseId(messageId)
  if (!id) throw new HttpError(400, 'Message invalide')
  const row = await get(
    `SELECT m.id, m.conversation_id, m.sender_id, m.type, m.is_deleted, m.gif FROM messages m WHERE m.id = ?`,
    [id]
  )
  // 404 aussi pour un message d'une conversation dont je ne fais pas partie : on ne révèle rien
  if (!row || !(await isMember(row.conversation_id, userId))) throw new HttpError(404, 'Message introuvable')
  if (row.is_deleted) throw new HttpError(400, 'Ce message a été supprimé')
  if (row.type === 'system') throw new HttpError(400, 'Un message système ne se modifie pas')
  return row
}

// Modifier SON message
const editMessage = async ({ messageId, userId, content }) => {
  const row = await loadForChange(messageId, userId)
  if (row.sender_id !== userId) throw new HttpError(403, 'Tu ne peux modifier que tes propres messages')
  if (row.gif) throw new HttpError(400, 'Un GIF ne se modifie pas')
  if (await get("SELECT id FROM attachments WHERE message_id = ? AND kind = 'voice'", [row.id])) throw new HttpError(400, 'Un vocal ne se modifie pas')
  const text = cleanMessage(content)
  if (!text) throw new HttpError(400, 'Message vide ou trop long')
  await run('UPDATE messages SET content = ?, edited_at = CURRENT_TIMESTAMP WHERE id = ?', [text, row.id])
  return getMessageById(row.id)
}

// Supprimer un message : son auteur, ou un admin du groupe. Le contenu est effacé pour de bon
// (l'historique garde seulement une trace "message supprimé").
const deleteMessage = async ({ messageId, userId }) => {
  const row = await loadForChange(messageId, userId)
  if (row.sender_id !== userId) {
    const me = await get(
      `SELECT cm.is_admin, c.is_group FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.conversation_id = ? AND cm.user_id = ?`,
      [row.conversation_id, userId]
    )
    if (!me?.is_group || !me.is_admin) throw new HttpError(403, 'Tu ne peux supprimer que tes propres messages')
  }
  await run("UPDATE messages SET is_deleted = 1, content = '', gif = NULL WHERE id = ?", [row.id])
  await run('DELETE FROM message_reactions WHERE message_id = ?', [row.id])
  await expireForMessage(row.id) // sa photo (s'il y en a une) libère sa place
  return { id: row.id, conversationId: row.conversation_id }
}

module.exports = {
  createMessage, createSystemMessage, editMessage, deleteMessage,
  getMessageById, getMessagePage, HttpError
}
