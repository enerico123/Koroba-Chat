// Petits validateurs partagés par les routes et le socket.

const MAX_MESSAGE_LENGTH = 2000
const MAX_CONV_NAME_LENGTH = 100

// Convertit une valeur en id entier positif, ou null si invalide
const parseId = (value) => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

// 15 caractères : assez pour un pseudo, et ça tient dans les listes sur un petit écran (les comptes plus anciens gardent le leur)
const MAX_USERNAME = 15
const cleanUsername = (value) => {
  if (typeof value !== 'string') return null
  const v = value.trim()
  if (/^ancien membre/i.test(v)) return null // réservé aux comptes supprimés (« Ancien membre #12 »)
  return v.length >= 2 && v.length <= MAX_USERNAME ? v : null
}

const cleanEmail = (value) => {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null
}

const isValidPassword = (value) =>
  typeof value === 'string' && value.length >= 6 && value.length <= 200

const cleanMessage = (value) => {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v.length > 0 && v.length <= MAX_MESSAGE_LENGTH ? v : null
}

const cleanConvName = (value) => {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v.length > 0 && v.length <= MAX_CONV_NAME_LENGTH ? v : null
}

module.exports = {
  MAX_MESSAGE_LENGTH,
  parseId,
  cleanUsername,
  cleanEmail,
  isValidPassword,
  cleanMessage,
  cleanConvName
}
