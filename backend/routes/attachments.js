const express = require('express')
const router = express.Router()
const { isMember } = require('../services/membership')
const { parseId } = require('../services/validate')
const { MAX_BYTES, MAX_VOICE_BYTES, isJpeg, voiceType, voiceDuration, cleanPeaks, filePath, save, saveVoice, find } = require('../services/attachments')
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

// POST /attachments/voice?conversationId=&duration=(ms)&peaks=12,40,… — corps = le son enregistré. Renvoie { id, duration, peaks }.
router.post('/voice', uploadLimiter, express.raw({ type: (req) => /^audio\//.test(req.headers['content-type'] || ''), limit: MAX_VOICE_BYTES }), async (req, res) => {
  const conversationId = parseId(req.query.conversationId)
  if (!conversationId) return res.status(400).json({ error: 'Conversation invalide' })
  try {
    if (!(await isMember(conversationId, req.user.id))) return res.status(404).json({ error: 'Conversation introuvable' })
    const type = voiceType(req.body)
    const duration = voiceDuration(req.query.duration)
    if (!type || !duration) return res.status(400).json({ error: 'Vocal invalide (5 minutes max)' })
    res.status(201).json(await saveVoice({
      conversationId, uploaderId: req.user.id, buffer: req.body, type, duration, peaks: cleanPeaks(req.query.peaks)
    }))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// GET /attachments/:id — la photo ou le vocal, réservé aux membres de la discussion. 410 = fichier supprimé (place libérée).
router.get('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Fichier invalide' })
  try {
    const row = await find(id)
    if (!row || !(await isMember(row.conversation_id, req.user.id))) return res.status(404).json({ error: 'Fichier introuvable' })
    if (!row.available) return res.status(410).json({ error: 'Fichier indisponible' })
    res.set({ 'Content-Type': row.mime || 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" })
    res.sendFile(filePath(row.file), (err) => {
      if (err && !res.headersSent) res.status(err.code === 'ENOENT' ? 410 : 500).json({ error: 'Fichier indisponible' })
    })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
