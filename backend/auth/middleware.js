const { identify } = require('./identity')

const authMiddleware = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1]

  if (!token) {
    return res.status(401).json({ error: 'Token manquant' })
  }

  try {
    req.user = await identify(token)
    next()
  } catch (err) {
    return res.status(401).json({ error: 'Token invalide' })
  }
}

module.exports = authMiddleware