const express = require('express')
const router = express.Router()
const { isMember } = require('../services/membership')
const { parseId } = require('../services/validate')
const { MAX_BYTES, isJpeg, filePath, save, find } = require('../services/attachments')
const { uploadLimiter } = require('../middleware/rateLimit')

// POST /attachments?conversationId=&w=&h= — corps = image JPEG (le client la réduit avant). Renvoie { id, width, height }.
// La photo n'apparaît dans la discussion qu'une fois rattachée à un message (send_message avec attachmentId).
router.post('/', uploadLimiter, express.raw({ type: 'image/jpeg', limit: MAX_BYTES }), async (req, res) => {
  const conversationId = parseId(req.query.conversationId)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  try {
    if (!(await isMember(conversationId, req.user.id))) return res.status(404).json({ error: 'Conversation introuvable' })
    if (!isJpeg(req.body)) return res.status(400).json({ error: 'Image JPEG invalide ou trop lourde (600 Ko max)' })
    const attachment = await save({
      conversationId, uploaderId: req.user.id, buffer: req.body, width: req.query.w, height: req.query.h
    })
    res.status(201).json(attachment)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// GET /attachments/:id — l'image, réservée aux membres de la discussion. 410 = photo supprimée (place libérée).
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Photo invalide' })
  try {
    const row = await find(id)
    if (!row || !(await isMember(row.conversation_id, req.user.id))) return res.status(404).json({ error: 'Photo introuvable' })
    if (!row.available) return res.status(410).json({ error: 'Photo indisponible' })
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" })
    res.sendFile(filePath(row.file), (err) => {
      if (err && !res.headersSent) res.status(err.code === 'ENOENT' ? 410 : 500).json({ error: 'Photo indisponible' })
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
