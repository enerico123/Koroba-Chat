// Présence en ligne : un utilisateur est "en ligne" tant qu'au moins un de ses appareils est connecté.
const connections = new Map() // userId -> nombre de sockets connectées

// Renvoie true si c'est la PREMIÈRE connexion de cet utilisateur (il vient de passer en ligne)
const connect = (userId) => {
  const n = (connections.get(userId) || 0) + 1
  connections.set(userId, n)
  return n === 1
}

// Renvoie true si c'était la DERNIÈRE connexion (il vient de passer hors ligne)
const disconnect = (userId) => {
  const n = (connections.get(userId) || 0) - 1
  if (n <= 0) {
    connections.delete(userId)
    return true
  }
  connections.set(userId, n)
  return false
}

const isOnline = (userId) => connections.has(userId)

module.exports = { connect, disconnect, isOnline }
