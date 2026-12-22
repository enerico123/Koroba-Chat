const express = require('express')
const router = express.Router()
const { getPublicKey, saveSubscription, removeSubscription, sendToUsers } = require('../services/push')

const MAX_FIELD = 2048

const validEndpoint = (e) => {
  if (typeof e !== 'string' || e.length > MAX_FIELD) return false
  try { return new URL(e).protocol === 'https:' } catch { return false }
}
const validKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 256

// GET /push/key -> clé publique pour s'abonner
router.get('/key', async (req, res) => {
  try {
    res.json({ publicKey: await getPublicKey() })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /push/subscribe { endpoint, keys: { p256dh, auth } } -> cet appareil reçoit les notifications
router.post('/subscribe', async (req, res) => {
  const { endpoint, keys } = req.body || {}
  if (!validEndpoint(endpoint) || !validKey(keys?.p256dh) || !validKey(keys?.auth)) {
    return res.status(400).json({ error: 'Abonnement invalide' })
  }
  try {
    await saveSubscription(req.user.id, { endpoint, keys })
    res.status(201).json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /push/unsubscribe { endpoint } -> cet appareil ne reçoit plus rien
router.post('/unsubscribe', async (req, res) => {
  const { endpoint } = req.body || {}
  if (typeof endpoint !== 'string' || endpoint.length > MAX_FIELD) return res.status(400).json({ error: 'Abonnement invalide' })
  try {
    await removeSubscription(req.user.id, endpoint)
    res.json({ ok: true })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// POST /push/test -> envoie une notification de test à MES appareils
router.post('/test', async (req, res) => {
  await sendToUsers([req.user.id], { title: 'Koroba-Chat', body: 'Les notifications fonctionnent ✅', conversationId: null })
  res.json({ ok: true })
})

module.exports = router
