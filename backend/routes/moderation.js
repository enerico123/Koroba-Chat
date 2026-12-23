const express = require('express')
const { run, get } = require('../services/db')
const { isMember } = require('../services/membership')
const { parseId } = require('../services/validate')
const { listBlocked, announceBlocks } = require('../services/blocks')
const { parseGif } = require('../services/gifs')
const mailer = require('../services/mailer')

const blocks = express.Router()
const reports = express.Router()

// GET /blocks — les personnes que j'ai bloquées
blocks.get('/', async (req, res) => {
  try {
    res.json(await listBlocked(req.user.id))
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// PUT /blocks/:userId — bloquer (plus de messages privés dans les deux sens, ses messages masqués, plus de notifications)
blocks.put('/:userId', async (req, res) => {
  const target = parseId(req.params.userId)
  if (!target) return res.status(400).json({ error: 'Utilisateur invalide' })
  if (target === req.user.id) return res.status(400).json({ error: 'Tu ne peux pas te bloquer toi-même' })
  try {
    if (!(await get('SELECT id FROM users WHERE id = ? AND deleted_at IS NULL', [target]))) return res.status(404).json({ error: 'Utilisateur introuvable' })
    await run('INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)', [req.user.id, target])
    await announceBlocks(req.app.get('io'), req.user.id)
    res.json({ blocked: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// DELETE /blocks/:userId — débloquer
blocks.delete('/:userId', async (req, res) => {
  const target = parseId(req.params.userId)
  if (!target) return res.status(400).json({ error: 'Utilisateur invalide' })
  try {
    await run('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, target])
    await announceBlocks(req.app.get('io'), req.user.id)
    res.json({ blocked: false })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

const REASONS = ['spam', 'harcelement', 'inapproprie', 'autre']
const MAX_REPORTS_PER_DAY = 20

// POST /reports { messageId, reason, details? } — signaler un message d'une discussion dont je fais partie
reports.post('/', async (req, res) => {
  const messageId = parseId(req.body?.messageId)
  const reason = req.body?.reason
  const details = typeof req.body?.details === 'string' ? req.body.details.trim().slice(0, 500) : ''
  if (!messageId) return res.status(400).json({ error: 'Message invalide' })
  if (!REASONS.includes(reason)) return res.status(400).json({ error: 'Choisis un motif' })
  try {
    const m = await get(
      `SELECT m.id, m.conversation_id, m.sender_id, m.content, m.is_deleted, m.type, m.gif,
              EXISTS(SELECT 1 FROM attachments WHERE message_id = m.id AND kind = 'photo') AS has_photo,
              EXISTS(SELECT 1 FROM attachments WHERE message_id = m.id AND kind = 'voice') AS has_voice, u.username
       FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
      [messageId]
    )
    // 404 aussi pour une discussion dont je ne fais pas partie : on ne révèle rien
    if (!m || !(await isMember(m.conversation_id, req.user.id))) return res.status(404).json({ error: 'Message introuvable' })
    if (m.sender_id === req.user.id) return res.status(400).json({ error: 'Tu ne peux pas signaler ton propre message' })
    if (m.type === 'system') return res.status(400).json({ error: 'Ce message ne peut pas être signalé' })

    const { today } = await get(`SELECT COUNT(*) AS today FROM reports WHERE reporter_id = ? AND created_at > datetime('now', '-1 day')`, [req.user.id])
    if (today >= MAX_REPORTS_PER_DAY) return res.status(429).json({ error: 'Trop de signalements aujourd\'hui' })

    const gifUrl = parseGif(m.gif)?.url || null
    const inserted = await run(
      `INSERT OR IGNORE INTO reports (reporter_id, reported_user_id, conversation_id, message_id, message_content, has_photo, has_voice, gif_url, reason, details)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, m.sender_id, m.conversation_id, m.id, m.is_deleted ? '' : m.content, m.has_photo, m.has_voice, gifUrl, reason, details || null]
    )
    // Prévient l'administrateur par email (si les emails sont activés) ; un signalement déjà fait n'envoie rien de plus
    const to = process.env.ADMIN_EMAIL || process.env.SMTP_USER
    if (inserted.changes && to && mailer.enabled()) {
      const reporter = await get('SELECT username FROM users WHERE id = ?', [req.user.id])
      mailer.sendMail({
        to, subject: `Signalement #${inserted.lastID} — Koroba-Chat`,
        text: `${reporter.username} a signalé un message de ${m.username} (motif : ${reason}).\n\n« ${(m.content || '').slice(0, 300)} »${m.has_photo ? ' [+ photo]' : ''}${m.has_voice ? ' [message vocal]' : ''}${gifUrl ? `\nGIF : ${gifUrl}` : ''}\n${details ? `\nPrécision : ${details}\n` : ''}\nSur le serveur : sudo koroba-admin reports`
      }).catch((err) => console.error('Mail de signalement impossible :', err.message))
    }
    res.status(201).json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = { blocks, reports }
