const express = require('express')
const router = express.Router()
const { run, get, all } = require('../services/db')
const { isMember } = require('../services/membership')
const { convRoom, userRoom, connectMember, disconnectMember } = require('../services/rooms')
const { createSystemMessage } = require('../services/messages')
const { parseId, cleanConvName } = require('../services/validate')
const { MAX_BYTES, isJpeg } = require('../services/avatars')
const { listConversations, getConversationFor, markRead, deleteConversation } = require('../services/conversations')

// Si une demande simultanée vient de créer la même discussion privée, ses membres ne sont peut-être pas
// encore tous inscrits : on patiente un court instant plutôt que de renvoyer une conversation "vide".
const getConversationWhenReady = async (conversationId, userId) => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const conversation = await getConversationFor(conversationId, userId)
    if (conversation && conversation.member_ids.length >= 2) return conversation
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return getConversationFor(conversationId, userId)
}

// GET /conversations -> mes conversations (non lus + dernier message), la plus récente d'abord
router.get('/', async (req, res) => {
  try {
    res.json(await listConversations(req.user.id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// PUT /conversations/:id/mute { muted: true|false } -> sourdine pour MOI seulement (plus de push ni de son)
router.put('/:id/mute', async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  if (typeof req.body?.muted !== 'boolean') return res.status(400).json({ error: 'muted doit être true ou false' })
  try {
    const { changes } = await run(
      'UPDATE conversation_members SET muted = ? WHERE conversation_id = ? AND user_id = ?',
      [req.body.muted ? 1 : 0, conversationId, req.user.id]
    )
    if (changes === 0) return res.status(404).json({ error: 'Conversation introuvable' })
    // Mes autres appareils se mettent à jour
    req.app.get('io').to(userRoom(req.user.id)).emit('conversation_muted', { conversationId, muted: req.body.muted })
    res.json({ muted: req.body.muted })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /conversations/:id/read -> marque comme lu (jusqu'à messageId, ou jusqu'au dernier message)
router.post('/:id/read', async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  const upTo = req.body?.messageId === undefined ? null : parseId(req.body.messageId)
  if (req.body?.messageId !== undefined && !upTo) return res.status(400).json({ error: 'Message invalide' })

  try {
    if (!(await isMember(conversationId, req.user.id))) {
      return res.status(404).json({ error: 'Conversation introuvable' })
    }
    const lastRead = await markRead(conversationId, req.user.id, upTo)

    const io = req.app.get('io')
    // Mes autres appareils remettent le compteur à zéro ; les membres voient "Vu"
    io.to(userRoom(req.user.id)).emit('conversation_read', { conversationId, lastReadMessageId: lastRead })
    io.to(convRoom(conversationId)).emit('read_receipt', { conversationId, userId: req.user.id, lastReadMessageId: lastRead })

    res.json({ last_read_message_id: lastRead })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /conversations -> crée un groupe, ou ouvre (en la créant si besoin) une discussion privée
router.post('/', async (req, res) => {
  const userId = req.user.id
  const isGroup = req.body?.is_group !== false // groupe par défaut
  const name = cleanConvName(req.body?.name)
  const rawMembers = req.body?.members ?? []

  if (isGroup && !name) {
    return res.status(400).json({ error: 'Nom de groupe invalide (1 à 100 caractères)' })
  }
  if (!Array.isArray(rawMembers)) {
    return res.status(400).json({ error: 'members doit être une liste' })
  }

  // ids valides, sans doublon, sans le créateur (ajouté à part)
  const memberIds = [...new Set(rawMembers.map(parseId))].filter(id => id !== userId)
  if (memberIds.includes(null)) {
    return res.status(400).json({ error: 'Id de membre invalide' })
  }
  if (!isGroup && memberIds.length !== 1) {
    return res.status(400).json({ error: 'Une discussion privée a exactement un autre membre' })
  }
  if (memberIds.length > 100) {
    return res.status(400).json({ error: 'Trop de membres (100 maximum)' })
  }

  try {
    if (memberIds.length > 0) {
      const found = await all(
        `SELECT id FROM users WHERE deleted_at IS NULL AND id IN (${memberIds.map(() => '?').join(',')})`,
        memberIds
      )
      if (found.length !== memberIds.length) {
        return res.status(404).json({ error: 'Un des membres est introuvable' })
      }
    }

    const io = req.app.get('io')
    const dmKey = isGroup ? null : [userId, memberIds[0]].sort((x, y) => x - y).join(':')

    // Discussion privée déjà existante : on la renvoie telle quelle
    if (dmKey) {
      const existing = await get('SELECT id FROM conversations WHERE dm_key = ?', [dmKey])
      if (existing) return res.status(200).json(await getConversationWhenReady(existing.id, userId))
    }

    // 1. Créer la conversation
    let conversationId
    try {
      const created = await run(
        'INSERT INTO conversations (name, is_group, created_by, dm_key) VALUES (?, ?, ?, ?)',
        [isGroup ? name : null, isGroup ? 1 : 0, userId, dmKey]
      )
      conversationId = created.lastID
    } catch (err) {
      // Deux demandes simultanées pour la même discussion privée : la contrainte UNIQUE a tranché
      if (dmKey && err.code === 'SQLITE_CONSTRAINT') {
        const existing = await get('SELECT id FROM conversations WHERE dm_key = ?', [dmKey])
        return res.status(200).json(await getConversationWhenReady(existing.id, userId))
      }
      throw err
    }

    // 2. Créateur (admin d'un groupe) puis les autres membres
    await run(
      'INSERT INTO conversation_members (conversation_id, user_id, is_admin) VALUES (?, ?, ?)',
      [conversationId, userId, isGroup ? 1 : 0]
    )
    for (const memberId of memberIds) {
      await run(
        'INSERT INTO conversation_members (conversation_id, user_id) VALUES (?, ?)',
        [conversationId, memberId]
      )
    }

    // 3. Temps réel : le créateur et les membres rejoignent la room tout de suite
    io.in(userRoom(userId)).socketsJoin(convRoom(conversationId))
    memberIds.forEach(memberId => connectMember(io, memberId, conversationId))

    res.status(201).json(await getConversationFor(conversationId, userId))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// Annonce un événement dans la conversation (message système + rafraîchissement des clients)
const announce = async (io, conversationId, actorId, content) => {
  const message = await createSystemMessage({ conversationId, actorId, content })
  io.to(convRoom(conversationId)).emit('new_message', message)
  io.to(convRoom(conversationId)).emit('conversation_updated', { conversationId })
}

// PATCH /conversations/:id -> renommer un groupe (admin)
router.patch('/:id', async (req, res) => {
  const conversationId = parseId(req.params.id)
  const name = cleanConvName(req.body?.name)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  if (!name) return res.status(400).json({ error: 'Nom de groupe invalide (1 à 100 caractères)' })

  try {
    const me = await get(
      `SELECT cm.is_admin, c.is_group, c.name FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.conversation_id = ? AND cm.user_id = ?`,
      [conversationId, req.user.id]
    )
    if (!me) return res.status(404).json({ error: 'Conversation introuvable' })
    if (!me.is_group) return res.status(400).json({ error: 'Une discussion privée ne se renomme pas' })
    if (!me.is_admin) return res.status(403).json({ error: 'Réservé aux admins du groupe' })

    if (name !== me.name) {
      await run('UPDATE conversations SET name = ? WHERE id = ?', [name, conversationId])
      const actor = await get('SELECT username FROM users WHERE id = ?', [req.user.id])
      await announce(req.app.get('io'), conversationId, req.user.id, `${actor.username} a renommé le groupe en « ${name} »`)
    }
    res.json(await getConversationFor(conversationId, req.user.id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// Charge mon rôle dans un groupe ; répond directement (et renvoie null) si ce n'est pas un groupe dont je suis admin
const adminOfGroup = async (req, res, conversationId) => {
  const me = await get(
    `SELECT cm.is_admin, c.is_group FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
     WHERE cm.conversation_id = ? AND cm.user_id = ?`,
    [conversationId, req.user.id]
  )
  if (!me) { res.status(404).json({ error: 'Conversation introuvable' }); return null }
  if (!me.is_group) { res.status(400).json({ error: "Une discussion privée n'a pas de photo de groupe" }); return null }
  if (!me.is_admin) { res.status(403).json({ error: 'Réservé aux admins du groupe' }); return null }
  return me
}

// PUT /conversations/:id/avatar — corps = image JPEG (le client la recadre et la réduit) ; admins du groupe
router.put('/:id/avatar', express.raw({ type: 'image/jpeg', limit: MAX_BYTES }), async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  try {
    if (!(await adminOfGroup(req, res, conversationId))) return
    if (!isJpeg(req.body)) return res.status(400).json({ error: 'Image JPEG invalide ou trop lourde (100 Ko max)' })
    await run('UPDATE conversations SET avatar = ?, avatar_v = avatar_v + 1 WHERE id = ?', [req.body, conversationId])
    const actor = await get('SELECT username FROM users WHERE id = ?', [req.user.id])
    await announce(req.app.get('io'), conversationId, req.user.id, `${actor.username} a changé la photo du groupe`)
    res.json(await getConversationFor(conversationId, req.user.id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// DELETE /conversations/:id/avatar — retirer la photo du groupe (admins)
router.delete('/:id/avatar', async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  try {
    if (!(await adminOfGroup(req, res, conversationId))) return
    await run('UPDATE conversations SET avatar = NULL, avatar_v = avatar_v + 1 WHERE id = ?', [conversationId])
    const actor = await get('SELECT username FROM users WHERE id = ?', [req.user.id])
    await announce(req.app.get('io'), conversationId, req.user.id, `${actor.username} a retiré la photo du groupe`)
    res.json(await getConversationFor(conversationId, req.user.id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// GET /conversations/:id/avatar — l'image, réservée aux membres (l'URL porte ?v=… pour le cache)
router.get('/:id/avatar', async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  try {
    if (!(await isMember(conversationId, req.user.id))) return res.status(404).json({ error: 'Conversation introuvable' })
    const row = await get('SELECT avatar FROM conversations WHERE id = ?', [conversationId])
    if (!row?.avatar) return res.status(404).json({ error: 'Pas de photo' })
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" })
    res.send(row.avatar)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /conversations/:id/leave -> quitter un groupe
router.post('/:id/leave', async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })

  try {
    const me = await get(
      `SELECT cm.is_admin, c.is_group FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.conversation_id = ? AND cm.user_id = ?`,
      [conversationId, req.user.id]
    )
    if (!me) return res.status(404).json({ error: 'Conversation introuvable' })
    if (!me.is_group) return res.status(400).json({ error: 'On ne quitte pas une discussion privée' })

    const io = req.app.get('io')
    const actor = await get('SELECT username FROM users WHERE id = ?', [req.user.id])

    await run('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [conversationId, req.user.id])
    disconnectMember(io, req.user.id, conversationId)

    const remaining = await all(
      'SELECT user_id, is_admin FROM conversation_members WHERE conversation_id = ? ORDER BY joined_at, user_id',
      [conversationId]
    )
    if (remaining.length === 0) {
      await deleteConversation(conversationId) // le dernier part : le groupe disparaît
      return res.json({ ok: true })
    }

    await announce(io, conversationId, req.user.id, `${actor.username} a quitté le groupe`)

    // Plus aucun admin : le membre le plus ancien le devient
    if (!remaining.some(m => m.is_admin)) {
      const heir = remaining[0]
      await run('UPDATE conversation_members SET is_admin = 1 WHERE conversation_id = ? AND user_id = ?', [conversationId, heir.user_id])
      const heirUser = await get('SELECT username FROM users WHERE id = ?', [heir.user_id])
      await announce(io, conversationId, heir.user_id, `${heirUser.username} est maintenant admin`)
    }
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
