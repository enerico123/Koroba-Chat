const express = require('express')
const router = express.Router()
const db = require('../database')
const { parseId, cleanUsername } = require('../services/validate')

// GET /users?search=pseudo — trouve un user par pseudo exact (null si introuvable)
router.get('/', (req, res) => {
  const search = req.query.search

  if (typeof search !== 'string' || !search.trim()) return res.json([])

  db.get(
    'SELECT id, username FROM users WHERE LOWER(username) = LOWER(?)',
    [search.trim()],
    (err, user) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      if (!user) return res.json(null)  // user pas trouvé
      res.json(user)
    }
  )
})

// GET /users/:id — profil d'un user (l'email n'est visible que par le propriétaire)
router.get('/:id', (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Id invalide' })

  const isSelf = id === req.user.id
  const columns = isSelf
    ? 'id, username, email, created_at, is_online'
    : 'id, username, created_at, is_online'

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
