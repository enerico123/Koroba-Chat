const express = require('express')
const router = express.Router()
const db = require('../database')
const { run } = require('../services/db')
const { parseId, cleanUsername } = require('../services/validate')
const { MAX_BYTES, avatarV, isJpeg, setAvatar, getAvatar, announceAvatar } = require('../services/avatars')

// PUT /users/me/avatar — corps = image JPEG (le client la redimensionne). Doit rester AVANT les routes /:id
router.put('/me/avatar', express.raw({ type: 'image/jpeg', limit: MAX_BYTES }), async (req, res) => {
  if (!isJpeg(req.body)) return res.status(400).json({ error: 'Image JPEG invalide ou trop lourde (100 Ko max)' })
  try {
    const v = await setAvatar(req.user.id, req.body)
    announceAvatar(req.app.get('io'), req.user.id, v).catch(() => {})
    res.json({ avatar_v: v })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// DELETE /users/me/avatar — retirer ma photo
router.delete('/me/avatar', async (req, res) => {
  try {
    await run('UPDATE users SET avatar = NULL, avatar_v = avatar_v + 1 WHERE id = ?', [req.user.id])
    announceAvatar(req.app.get('io'), req.user.id, null).catch(() => {})
    res.json({ avatar_v: null })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

// GET /users/:id/avatar — l'image (connexion requise ; l'URL porte ?v=… pour le cache)
router.get('/:id/avatar', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Id invalide' })
  try {
    const row = await getAvatar(id)
    if (!row?.avatar) return res.status(404).json({ error: 'Pas de photo' })
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" })
    res.send(row.avatar)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})


// GET /users?search=pseudo — trouve un user par pseudo exact (null si introuvable)
router.get('/', (req, res) => {
  const search = req.query.search

  if (typeof search !== 'string' || !search.trim()) return res.json([])

  db.get(
    'SELECT id, username, ' + avatarV('users') + ' AS avatar_v FROM users WHERE LOWER(username) = LOWER(?)',
    [search.trim()],
    (err, user) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      if (!user) return res.json(null)  // user pas trouvé
      res.json(user)
    }
  )
})

// GET /users/search?q=blo — suggestions : pseudos qui CONTIENNENT les lettres tapées (3 minimum, 8 résultats, jamais moi).
// Ceux qui commencent par les lettres tapées passent en premier.
const MIN_SEARCH = 3
const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c)
router.get('/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  if (q.length < MIN_SEARCH || q.length > 30) return res.json([])
  const esc = likeEscape(q)
  db.all(
    `SELECT u.id, u.username, ${avatarV('u')} AS avatar_v FROM users u
     WHERE u.id != ? AND u.username LIKE ? ESCAPE '\\'
     ORDER BY (u.username LIKE ? ESCAPE '\\') DESC, LOWER(u.username) LIMIT 8`,
    [req.user.id, '%' + esc + '%', esc + '%'],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      res.json(rows)
    }
  )
})

// GET /users/contacts — les gens avec qui je partage au moins une conversation
router.get('/contacts', (req, res) => {
  db.all(
    `SELECT DISTINCT u.id, u.username, ${avatarV('u')} AS avatar_v
     FROM conversation_members me
     JOIN conversation_members other ON other.conversation_id = me.conversation_id AND other.user_id != me.user_id
     JOIN users u ON u.id = other.user_id
     WHERE me.user_id = ?
     ORDER BY LOWER(u.username)`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      res.json(rows)
    }
  )
})

// GET /users/:id — profil d'un user (l'email n'est visible que par le propriétaire)
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Id invalide' })

  const isSelf = id === req.user.id
  const columns = isSelf
    ? 'id, username, email, created_at, is_online, ' + avatarV('users') + ' AS avatar_v'
    : 'id, username, created_at, is_online, ' + avatarV('users') + ' AS avatar_v'

  db.get(`SELECT ${columns} FROM users WHERE id = ?`, [id], (err, user) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' })
    if (!user) return res.status(404).json({ error: 'User introuvable' })
    res.json(user)
  })
})

// PUT /users/:id — modifier SON profil
router.put('/:id', (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Id invalide' })
  if (id !== req.user.id) return res.status(403).json({ error: 'Tu ne peux modifier que ton propre profil' })

  const username = cleanUsername(req.body?.username)
  if (!username) return res.status(400).json({ error: "Nom d'utilisateur invalide (2 à 30 caractères)" })

  // Pseudo déjà pris par quelqu'un d'autre ?
  db.get(
    'SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?',
    [username, id],
    (err, existing) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      if (existing) return res.status(409).json({ error: "Nom d'utilisateur déjà pris" })

      db.run('UPDATE users SET username = ? WHERE id = ?', [username, id], function (err) {
        if (err) return res.status(500).json({ error: 'Erreur serveur' })
        res.json({ message: 'Profil mis à jour ✅', username })
      })
    }
  )
})

module.exports = router
