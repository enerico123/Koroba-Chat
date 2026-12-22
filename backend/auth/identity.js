// Identifie l'appelant à partir d'un jeton : signature valide, compte existant, et version de session à jour
// (changer de mot de passe ou faire réinitialiser son compte invalide aussitôt les anciens jetons).
// Le pseudo vient de la base : il reste juste après un changement de pseudo.
const { verifyToken } = require('./jwt')
const { get } = require('../services/db')

const identify = async (token) => {
  const decoded = verifyToken(token) // lève si invalide ou expiré
  const user = await get('SELECT id, username, token_version FROM users WHERE id = ?', [decoded.id])
  if (!user || user.token_version !== (decoded.tv || 0)) throw new Error('Session révoquée')
  return { id: user.id, username: user.username, tv: user.token_version }
}

module.exports = { identify }
