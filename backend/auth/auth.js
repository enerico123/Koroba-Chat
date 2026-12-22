const db = require('../database')
const { hashPassword, comparePassword } = require('./hash')
const { generateToken } = require('./jwt')
const { cleanUsername, cleanEmail, isValidPassword } = require('../services/validate')
const { sendVerificationQuietly } = require('./email')

// Inscription
const register = (req, res) => {
  const username = cleanUsername(req.body?.username)
  const email = cleanEmail(req.body?.email)
  const password = req.body?.password

  if (!username) return res.status(400).json({ error: "Nom d'utilisateur invalide (2 à 30 caractères)" })
  if (!email) return res.status(400).json({ error: 'Email invalide' })
  if (!isValidPassword(password)) return res.status(400).json({ error: 'Mot de passe trop court (6 caractères minimum)' })

  // 1. Vérifier que l'email / le pseudo n'existent pas déjà (insensible à la casse)
  db.get(
    'SELECT username, email FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)',
    [email, username],
    async (err, user) => {
      if (err) return res.status(500).json({ error: 'Erreur serveur' })
      if (user) {
        const emailPris = user.email.toLowerCase() === email.toLowerCase()
        return res.status(400).json({ error: emailPris ? 'Email déjà utilisé' : "Nom d'utilisateur déjà pris" })
      }

      // 2. Hasher le mot de passe
      const hashedPassword = await hashPassword(password)

      // 3. Sauvegarder en DB
      db.run(
        'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
        [username, email, hashedPassword],
        function (err) {
          if (err) {
            // course entre deux inscriptions : la contrainte UNIQUE de la base a tranché
            if (err.code === 'SQLITE_CONSTRAINT') {
              return res.status(400).json({ error: 'Email ou nom d\'utilisateur déjà utilisé' })
            }
            return res.status(500).json({ error: 'Erreur création compte' })
          }

          // 4. Générer le token
          sendVerificationQuietly({ id: this.lastID, username, email }) // mail de confirmation (si les emails sont activés)
          const token = generateToken({ id: this.lastID, username })
          res.status(201).json({ token, userId: this.lastID, username })
        }
      )
    }
  )
}

// Connexion
const login = (req, res) => {
  const email = req.body?.email
  const password = req.body?.password

  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Email et mot de passe requis' })
  }

  // 1. Chercher le user en DB
  db.get('SELECT id, username, password, token_version FROM users WHERE LOWER(email) = LOWER(?)', [email.trim()], async (err, user) => {
    if (err) return res.status(500).json({ error: 'Erreur serveur' })

    // Même message si l'email n'existe pas ou si le mot de passe est faux :
    // on ne révèle pas quels emails ont un compte.
    const match = user ? await comparePassword(password, user.password) : false
    if (!match) return res.status(400).json({ error: 'Email ou mot de passe incorrect' })

    // 2. Générer le token
    const token = generateToken(user)
    res.status(200).json({ token, userId: user.id, username: user.username })
  })
}

module.exports = { register, login }
