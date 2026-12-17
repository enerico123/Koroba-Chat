const express = require('express')
const router = express.Router()
const db = require('../database')
const { isMember } = require('../services/membership')
const { createMessage } = require('../services/messages')
const { convRoom } = require('../services/rooms')
const { parseId } = require('../services/validate')

// GET /messages/:conversationId -> liste les messages (réservé aux membres)
router.get('/:conversationId', async (req, res) => {
  const conversationId = parseId(req.params.conversationId)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })

  try {
    if (!(await isMember(conversationId, req.user.id))) {
      return res.status(403).json({ error: "Tu n'es pas membre de cette conversation" })
    }

    db.all(
      `SELECT messages.*, users.username
       FROM messages
       JOIN users ON messages.sender_id = users.id
       WHERE messages.conversation_id = ?
       ORDER BY messages.id ASC`,
      [conversationId],
      (err, messages) => {
        if (err) return res.status(500).json({ error: 'Erreur serveur' })
        // Même forme que l'événement socket 'new_message'
        res.json(messages.map(m => ({ ...m, conversationId: m.conversation_id })))
      }
    )
  } catch (err) {
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /messages -> envoyer un message (alternative HTTP au socket, même logique + même diffusion)
router.post('/', async (req, res) => {
  try {
    const message = await createMessage({
      conversationId: req.body?.conversationId,
      senderId: req.user.id,
      content: req.body?.content
    })

    req.app.get('io').to(convRoom(message.conversationId)).emit('new_message', message)
    res.status(201).json(message)
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message })
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
