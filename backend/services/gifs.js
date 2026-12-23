// GIF Giphy : le navigateur cherche directement chez Giphy (ses règles interdisent de passer par notre serveur),
// puis envoie { id, url, mp4, width, height } avec le message. On ne garde que cette référence.
const apiKey = () => (process.env.GIPHY_API_KEY || '').trim() || null

// Uniquement les serveurs d'images de Giphy : sinon n'importe quelle adresse pourrait être chargée chez les destinataires
const HOST_RE = /^(media\d*|i)\.giphy\.com$/
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const isSize = (n) => Number.isInteger(n) && n > 0 && n <= 5000

// Adresse d'un fichier de Giphy, ou null
const cleanUrl = (value) => {
  if (typeof value !== 'string' || value.length > 1000) return null
  let url
  try { url = new URL(value) } catch { return null }
  if (url.protocol !== 'https:' || !HOST_RE.test(url.hostname) || url.port || url.username || url.password) return null
  return url.href
}

// url : image animée ; mp4 (facultatif) : la même en vidéo, plus légère.
// Renvoie un GIF propre, ou null s'il n'est pas valable
const cleanGif = (gif) => {
  if (!gif || typeof gif !== 'object') return null
  if (typeof gif.id !== 'string' || !ID_RE.test(gif.id) || !isSize(gif.width) || !isSize(gif.height)) return null
  const url = cleanUrl(gif.url)
  const hasMp4 = gif.mp4 !== undefined && gif.mp4 !== null
  const mp4 = hasMp4 ? cleanUrl(gif.mp4) : null
  if (!url || (hasMp4 && !mp4)) return null
  return { id: gif.id, url, ...(mp4 && { mp4 }), width: gif.width, height: gif.height }
}

const parseGif = (json) => (json ? JSON.parse(json) : null)

module.exports = { apiKey, cleanGif, parseGif }
