const express = require('express')
const router = express.Router()
const { run, get, all } = require('../services/db')
const { isMember } = require('../services/membership')
const { convRoom, userRoom } = require('../services/rooms')
const { parseId, cleanConvName } = require('../services/validate')
const { listConversations, getConversationFor, markRead } = require('../services/conversations')

// Fait entrer les sockets déjà connectés d'un user dans la room de la conv,
// et le prévient pour que sa sidebar se mette à jour.
const connectMember = (io, userId, conversationId) => {
  io.in(userRoom(userId)).socketsJoin(convRoom(conversationId))
  io.to(userRoom(userId)).emit('added_to_conversation', { conversationId })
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
        `SELECT id FROM users WHERE id IN (${memberIds.map(() => '?').join(',')})`,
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
      if (existing) return res.status(200).json(await getConversationFor(existing.id, userId))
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
        return res.status(200).json(await getConversationFor(existing.id, userId))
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

// POST /conversations/:id/members -> ajouter un membre (réservé aux membres d'un groupe)
router.post('/:id/members', async (req, res) => {
  const conversationId = parseId(req.params.id)
  const targetId = parseId(req.body?.userId)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  if (!targetId) return res.status(400).json({ error: 'Utilisateur invalide' })

  try {
    // 404 (et non 403) : on ne révèle pas l'existence d'une conversation à un non-membre
    if (!(await isMember(conversationId, req.user.id))) {
      return res.status(404).json({ error: 'Conversation introuvable' })
    }

    const conversation = await get('SELECT is_group FROM conversations WHERE id = ?', [conversationId])
    if (!conversation?.is_group) {
      return res.status(400).json({ error: "Impossible d'ajouter un membre à une conversation privée" })
    }

    if (!(await get('SELECT id FROM users WHERE id = ?', [targetId]))) {
      return res.status(404).json({ error: 'Utilisateur introuvable' })
    }

    if (await isMember(conversationId, targetId)) {
      return res.status(400).json({ error: 'Déjà membre du groupe' })
    }

    // Le nouveau membre voit l'historique, mais rien n'y est "non lu" : son curseur démarre au dernier message
    await run(
      `INSERT INTO conversation_members (conversation_id, user_id, last_read_message_id)
       VALUES (?, ?, COALESCE((SELECT MAX(id) FROM messages WHERE conversation_id = ?), 0))`,
      [conversationId, targetId, conversationId]
    )

    connectMember(req.app.get('io'), targetId, conversationId)
    res.status(201).json({ message: 'Membre ajouté ✅' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
