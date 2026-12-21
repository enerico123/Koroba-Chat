const express = require('express')
const router = express.Router()
const { all } = require('../services/db')
const { isMember } = require('../services/membership')
const { parseId } = require('../services/validate')

const MAX_QUERY = 100

// Neutralise les jokers de LIKE (% _) et l'antislash : la recherche est littérale
const escapeLike = (text) => text.replace(/[\\%_]/g, (c) => `\\${c}`)

// GET /search?q=texte[&conversationId=ID][&before=ID][&limit=30]
// Cherche dans les messages des conversations dont je suis membre (jamais ailleurs).
router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (q.length < 2) return res.status(400).json({ error: 'Tape au moins 2 caractères' })
  if (q.length > MAX_QUERY) return res.status(400).json({ error: 'Recherche trop longue' })

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 30, 1), 50)
  const conversationId = req.query.conversationId === undefined ? null : parseId(req.query.conversationId)
  const before = req.query.before === undefined ? null : parseId(req.query.before)
  if (req.query.conversationId !== undefined && !conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  if (req.query.before !== undefined && !before) return res.status(400).json({ error: 'Curseur invalide' })

  try {
    if (conversationId && !(await isMember(conversationId, req.user.id))) {
      return res.status(403).json({ error: "Tu n'es pas membre de cette conversation" })
    }

    const params = [req.user.id, req.user.id, `%${escapeLike(q)}%`]
    let extra = ''
    if (conversationId) { extra += ' AND m.conversation_id = ?'; params.push(conversationId) }
    if (before) { extra += ' AND m.id < ?'; params.push(before) }
    params.push(limit + 1)

    const rows = await all(
      `SELECT m.id, m.conversation_id, m.sender_id, substr(m.content, 1, 300) AS content, m.created_at,
              u.username, c.is_group, c.name, ou.username AS other_username
       FROM messages m
       JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
       JOIN conversations c ON c.id = m.conversation_id
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN conversation_members om ON om.conversation_id = c.id AND om.user_id != ? AND c.is_group = 0
       LEFT JOIN users ou ON ou.id = om.user_id
       WHERE m.is_deleted = 0 AND m.type = 'text' AND m.content LIKE ? ESCAPE '\\'${extra}
       ORDER BY m.id DESC
       LIMIT ?`,
      params
    )

    res.json({
      results: rows.slice(0, limit).map(r => ({
        id: r.id,
        conversationId: r.conversation_id,
        conversation_title: r.is_group ? r.name : r.other_username,
        is_group: !!r.is_group,
        sender_id: r.sender_id,
        username: r.username,
        content: r.content,
        created_at: r.created_at
      })),
      has_more: rows.length > limit
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
