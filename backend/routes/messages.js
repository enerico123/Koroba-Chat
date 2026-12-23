const express = require('express')
const router = express.Router()
const { isMember } = require('../services/membership')
const { createMessage, editMessage, deleteMessage, getMessagePage } = require('../services/messages')
const { convRoom } = require('../services/rooms')
const { parseId } = require('../services/validate')
const { toggleReaction } = require('../services/reactions')
const { notifyNewMessage } = require('../services/notify')

// GET /messages/:conversationId?limit=50&before=ID | after=ID | around=ID -> une page de l'historique (réservé aux membres)
router.get('/:conversationId', async (req, res) => {
  const conversationId = parseId(req.params.conversationId)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })

  const { before, after, around, limit } = req.query
  const given = [before, after, around].filter(v => v !== undefined)
  if (given.length > 1) return res.status(400).json({ error: 'Utilise un seul de before, after, around' })
  if (given.length === 1 && !parseId(given[0])) return res.status(400).json({ error: 'Identifiant de message invalide' })

  try {
    if (!(await isMember(conversationId, req.user.id))) {
      return res.status(403).json({ error: "Tu n'es pas membre de cette conversation" })
    }
    res.json(await getMessagePage(conversationId, {
      limit,
      before: parseId(before),
      after: parseId(after),
      around: parseId(around)
    }))
  } catch (err) {
    fail(res, err)
  }
})

// POST /messages -> envoyer un message (alternative HTTP au socket, même logique + même diffusion)
router.post('/', async (req, res) => {
  try {
    const { message, duplicate } = await createMessage({
      conversationId: req.body?.conversationId,
      senderId: req.user.id,
      content: req.body?.content,
      replyTo: req.body?.replyTo,
      clientId: req.body?.clientId,
      attachmentId: req.body?.attachmentId,
      gif: req.body?.gif
    })

    if (!duplicate) {
      req.app.get('io').to(convRoom(message.conversationId)).emit('new_message', message)
      notifyNewMessage(req.app.get('io'), message)
    }
    res.status(duplicate ? 200 : 201).json(message)
  } catch (err) {
    fail(res, err)
  }
})

// Répond à une erreur métier (HttpError) ou 500
const fail = (res, err) => {
  if (err.status) return res.status(err.status).json({ error: err.message })
  console.error(err)
  res.status(500).json({ error: 'Erreur serveur' })
}

// PATCH /messages/:id { content } -> modifier son message
router.patch('/:id', async (req, res) => {
  try {
    const message = await editMessage({ messageId: req.params.id, userId: req.user.id, content: req.body?.content })
    req.app.get('io').to(convRoom(message.conversationId)).emit('message_updated', message)
    res.json(message)
  } catch (err) {
    fail(res, err)
  }
})

// POST /messages/:id/reactions { emoji } -> pose / retire sa réaction
router.post('/:id/reactions', async (req, res) => {
  try {
    const result = await toggleReaction({ messageId: req.params.id, userId: req.user.id, emoji: req.body?.emoji })
    req.app.get('io').to(convRoom(result.conversationId)).emit('reaction_updated', result)
    res.json(result)
  } catch (err) {
    fail(res, err)
  }
})

// DELETE /messages/:id -> supprimer (son message, ou n'importe lequel si on est admin du groupe)
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await deleteMessage({ messageId: req.params.id, userId: req.user.id })
    req.app.get('io').to(convRoom(deleted.conversationId)).emit('message_deleted', deleted)
    res.json({ ok: true })
  } catch (err) {
    fail(res, err)
  }
})

module.exports = router
