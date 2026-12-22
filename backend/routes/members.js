// Membres d'une conversation : liste, ajout, retrait, droits d'admin.
// Montées sur /conversations/:id/members
const express = require('express')
const router = express.Router({ mergeParams: true })
const { run, get, all } = require('../services/db')
const { convRoom, connectMember, disconnectMember } = require('../services/rooms')
const { createSystemMessage } = require('../services/messages')
const { parseId } = require('../services/validate')
const presence = require('../services/presence')
const { avatarV } = require('../services/avatars')

// Charge le contexte de la requête : la conversation et MON rôle.
// Répond directement (et renvoie null) si la conversation est invalide ou si je n'en suis pas membre.
// 404 (et non 403) pour un non-membre : on ne révèle pas l'existence d'une conversation.
const loadContext = async (req, res) => {
  const conversationId = parseId(req.params.id)
  if (!conversationId) {
    res.status(400).json({ error: 'Conversation invalide' })
    return null
  }
  const row = await get(
    `SELECT cm.is_admin, c.is_group, c.created_by
     FROM conversation_members cm JOIN conversations c ON c.id = cm.conversation_id
     WHERE cm.conversation_id = ? AND cm.user_id = ?`,
    [conversationId, req.user.id]
  )
  if (!row) {
    res.status(404).json({ error: 'Conversation introuvable' })
    return null
  }
  return { conversationId, isAdmin: !!row.is_admin, isGroup: !!row.is_group, createdBy: row.created_by }
}

const requireGroupAdmin = (ctx, res) => {
  if (!ctx.isGroup) {
    res.status(400).json({ error: "Action impossible dans une discussion privée" })
    return false
  }
  if (!ctx.isAdmin) {
    res.status(403).json({ error: 'Réservé aux admins du groupe' })
    return false
  }
  return true
}

const announce = async (io, conversationId, actorId, content) => {
  const message = await createSystemMessage({ conversationId, actorId, content })
  io.to(convRoom(conversationId)).emit('new_message', message)
  io.to(convRoom(conversationId)).emit('conversation_updated', { conversationId })
}

const usernameOf = async (id) => (await get('SELECT username FROM users WHERE id = ?', [id]))?.username

// GET /conversations/:id/members
router.get('/', async (req, res) => {
  try {
    const ctx = await loadContext(req, res)
    if (!ctx) return

    const rows = await all(
      `SELECT u.id, u.username, u.last_seen, ${avatarV()} AS avatar_v, cm.is_admin, cm.joined_at, cm.last_read_message_id
       FROM conversation_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.conversation_id = ?
       ORDER BY cm.is_admin DESC, LOWER(u.username)`,
      [ctx.conversationId]
    )
    res.json(rows.map(r => ({
      id: r.id,
      username: r.username,
      avatar_v: r.avatar_v,
      is_admin: !!r.is_admin,
      is_creator: r.id === ctx.createdBy,
      joined_at: r.joined_at,
      last_read_message_id: r.last_read_message_id,
      is_online: presence.isOnline(r.id),
      last_seen: r.last_seen
    })))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /conversations/:id/members { userId } -> ajouter quelqu'un (admin)
router.post('/', async (req, res) => {
  const targetId = parseId(req.body?.userId)
  if (!targetId) return res.status(400).json({ error: 'Utilisateur invalide' })

  try {
    const ctx = await loadContext(req, res)
    if (!ctx || !requireGroupAdmin(ctx, res)) return

    const target = await usernameOf(targetId)
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable' })

    if (await get('SELECT 1 AS ok FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [ctx.conversationId, targetId])) {
      return res.status(400).json({ error: 'Déjà membre du groupe' })
    }

    // Le nouveau membre voit l'historique, mais rien n'y est "non lu" : son curseur démarre au dernier message
    await run(
      `INSERT INTO conversation_members (conversation_id, user_id, last_read_message_id)
       VALUES (?, ?, COALESCE((SELECT MAX(id) FROM messages WHERE conversation_id = ?), 0))`,
      [ctx.conversationId, targetId, ctx.conversationId]
    )

    const io = req.app.get('io')
    connectMember(io, targetId, ctx.conversationId)
    await announce(io, ctx.conversationId, req.user.id, `${await usernameOf(req.user.id)} a ajouté ${target}`)
    res.status(201).json({ message: 'Membre ajouté ✅' })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// DELETE /conversations/:id/members/:userId -> retirer un membre (admin ; pas un autre admin)
router.delete('/:userId', async (req, res) => {
  const targetId = parseId(req.params.userId)
  if (!targetId) return res.status(400).json({ error: 'Utilisateur invalide' })

  try {
    const ctx = await loadContext(req, res)
    if (!ctx || !requireGroupAdmin(ctx, res)) return
    if (targetId === req.user.id) return res.status(400).json({ error: 'Pour partir, utilise « Quitter le groupe »' })

    const target = await get(
      `SELECT cm.is_admin, u.username FROM conversation_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.conversation_id = ? AND cm.user_id = ?`,
      [ctx.conversationId, targetId]
    )
    if (!target) return res.status(404).json({ error: "Cet utilisateur n'est pas dans le groupe" })
    if (target.is_admin) return res.status(400).json({ error: "Retire d'abord les droits d'admin de cette personne" })

    await run('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?', [ctx.conversationId, targetId])

    const io = req.app.get('io')
    disconnectMember(io, targetId, ctx.conversationId)
    await announce(io, ctx.conversationId, req.user.id, `${await usernameOf(req.user.id)} a retiré ${target.username}`)
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// PUT /conversations/:id/members/:userId { is_admin } -> donner / retirer les droits d'admin (admin)
router.put('/:userId', async (req, res) => {
  const targetId = parseId(req.params.userId)
  if (!targetId) return res.status(400).json({ error: 'Utilisateur invalide' })
  if (typeof req.body?.is_admin !== 'boolean') return res.status(400).json({ error: 'is_admin doit être vrai ou faux' })
  const makeAdmin = req.body.is_admin

  try {
    const ctx = await loadContext(req, res)
    if (!ctx || !requireGroupAdmin(ctx, res)) return

    const target = await get(
      `SELECT cm.is_admin, u.username FROM conversation_members cm JOIN users u ON u.id = cm.user_id
       WHERE cm.conversation_id = ? AND cm.user_id = ?`,
      [ctx.conversationId, targetId]
    )
    if (!target) return res.status(404).json({ error: "Cet utilisateur n'est pas dans le groupe" })

    if (!!target.is_admin !== makeAdmin) {
      if (!makeAdmin) {
        // Le créateur ne peut être rétrogradé que par lui-même ; il faut toujours au moins un admin
        if (targetId === ctx.createdBy && req.user.id !== ctx.createdBy) {
          return res.status(403).json({ error: 'Seul le créateur du groupe peut modifier ses propres droits' })
        }
        const { n } = await get('SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ? AND is_admin = 1', [ctx.conversationId])
        if (n <= 1) return res.status(400).json({ error: 'Il faut au moins un admin dans le groupe' })
      }
      await run(
        'UPDATE conversation_members SET is_admin = ? WHERE conversation_id = ? AND user_id = ?',
        [makeAdmin ? 1 : 0, ctx.conversationId, targetId]
      )
      const actor = await usernameOf(req.user.id)
      await announce(
        req.app.get('io'), ctx.conversationId, req.user.id,
        makeAdmin ? `${actor} a nommé ${target.username} admin` : `${actor} a retiré les droits d'admin de ${target.username}`
      )
    }
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
