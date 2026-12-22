const express = require('express')
const router = express.Router()
const db = require('../database')
const { run, get } = require('../services/db')
const { hashPassword, comparePassword } = require('../auth/hash')
const { generateToken } = require('../auth/jwt')
const { isValidPassword } = require('../services/validate')
const { passwordLimiter } = require('../middleware/rateLimit')
const { userRoom, convRoom } = require('../services/rooms')
const { deleteAccount } = require('../services/accountDeletion')
const { getConversationIds } = require('../services/membership')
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

// POST /users/me/delete { password } (ou { confirm: "mon pseudo" } pour un compte Google sans mot de passe) — supprime MON compte.
// Irréversible : voir services/accountDeletion.js pour ce qui est effacé et ce qui reste.
router.post('/me/delete', passwordLimiter, async (req, res) => {
  try {
    const user = await get('SELECT id, username, password, password_set FROM users WHERE id = ? AND deleted_at IS NULL', [req.user.id])
    if (!user) return res.status(404).json({ error: 'Compte introuvable' })
    if (user.password_set) {
      const ok = typeof req.body?.password === 'string' && await comparePassword(req.body.password, user.password)
      if (!ok) return res.status(403).json({ error: 'Mot de passe incorrect' })
    } else {
      const ok = typeof req.body?.confirm === 'string' && req.body.confirm.trim().toLowerCase() === user.username.toLowerCase()
      if (!ok) return res.status(403).json({ error: 'Tape ton pseudo exactement pour confirmer' })
    }
    await deleteAccount(req.app.get('io'), user.id)
    res.json({ ok: true })
  } catch (err) {
    console.error('Erreur suppression de compte :', err)
    res.status(500).json({ error: 'Erreur serveur : le compte n\'a pas pu être supprimé, réessaie' })
  }
})

// POST /users/me/password { currentPassword, newPassword } — change MON mot de passe.
// Tous mes autres appareils sont déconnectés (token_version) ; la réponse contient le nouveau jeton de CET appareil.
// Un compte créé via Google n'a pas de mot de passe utilisable : il peut en choisir un sans l'ancien.
router.post('/me/password', passwordLimiter, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {}
  if (!isValidPassword(newPassword)) return res.status(400).json({ error: 'Nouveau mot de passe trop court (6 caractères minimum)' })
  try {
    const user = await get('SELECT id, username, password, password_set, token_version FROM users WHERE id = ?', [req.user.id])
    if (user.password_set) {
      const ok = typeof currentPassword === 'string' && await comparePassword(currentPassword, user.password)
      if (!ok) return res.status(400).json({ error: 'Mot de passe actuel incorrect' })
    }
    const tv = user.token_version + 1
    await run('UPDATE users SET password = ?, password_set = 1, token_version = ? WHERE id = ?', [await hashPassword(newPassword), tv, user.id])
    // Les autres appareils ne doivent plus recevoir de notifications ; celui-ci se réabonne tout seul
    await run('DELETE FROM push_subscriptions WHERE user_id = ?', [user.id])
    const io = req.app.get('io')
    const sockets = await io.in(userRoom(user.id)).fetchSockets()
    sockets.filter(s => s.user.tv !== tv).forEach(s => s.disconnect(true))
    res.json({ token: generateToken({ id: user.id, username: user.username, token_version: tv }) })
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
    'SELECT id, username, ' + avatarV('users') + ' AS avatar_v FROM users WHERE LOWER(username) = LOWER(?) AND deleted_at IS NULL',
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
     WHERE u.id != ? AND u.deleted_at IS NULL AND u.username LIKE ? ESCAPE '\\'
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
     WHERE me.user_id = ? AND u.deleted_at IS NULL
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
    ? 'id, username, email, created_at, is_online, password_set, email_verified, (google_sub IS NOT NULL) AS google_linked, ' + avatarV('users') + ' AS avatar_v'
    : 'id, username, created_at, is_online, ' + avatarV('users') + ' AS avatar_v'

  db.get(`SELECT ${columns} FROM users WHERE id = ?`, [id], (err, user) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' })
    if (!user) return res.status(404).json({ error: 'User introuvable' })
    res.json(user)
  })
})

// PUT /users/:id { username } — changer MON pseudo (les autres le voient aussitôt)
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ error: 'Id invalide' })
  if (id !== req.user.id) return res.status(403).json({ error: 'Tu ne peux modifier que ton propre profil' })

  const username = cleanUsername(req.body?.username)
  if (!username) return res.status(400).json({ error: "Nom d'utilisateur invalide (2 à 15 caractères)" })

  try {
    // Pseudo déjà pris par quelqu'un d'autre ? (changer seulement la casse de SON pseudo reste permis)
    const taken = await get('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?', [username, id])
    if (taken) return res.status(409).json({ error: "Nom d'utilisateur déjà pris" })
    try {
      await run('UPDATE users SET username = ? WHERE id = ?', [username, id])
    } catch (err) {
      if (err.code === 'SQLITE_CONSTRAINT') return res.status(409).json({ error: "Nom d'utilisateur déjà pris" })
      throw err
    }
    const io = req.app.get('io')
    const rooms = (await getConversationIds(id)).map(convRoom)
    io.to([userRoom(id), ...rooms]).emit('profile_updated', { userId: id, username })
    res.json({ message: 'Profil mis à jour ✅', username })
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: 'Erreur serveur' })
  }
})

module.exports = router
