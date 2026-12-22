const { run, get } = require('./db')
const { getConversationIds } = require('./membership')
const { convRoom, userRoom } = require('./rooms')

const MAX_BYTES = 100 * 1024

// Fragment SQL : numéro de version de la photo d'un user (NULL = pas de photo). alias = alias de la table users
const avatarV = (alias = 'u') => `CASE WHEN ${alias}.avatar IS NULL THEN NULL ELSE ${alias}.avatar_v END`

// Le client envoie toujours un JPEG redimensionné ; on vérifie la signature du fichier, pas ce qu'il prétend être.
const isJpeg = (buf) =>
  Buffer.isBuffer(buf) && buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9

const setAvatar = async (userId, buffer) => {
  await run('UPDATE users SET avatar = ?, avatar_v = avatar_v + 1 WHERE id = ?', [buffer, userId])
  return (await get(`SELECT ${avatarV()} AS v FROM users u WHERE u.id = ?`, [userId])).v
}

const getAvatar = (userId) => get('SELECT avatar FROM users WHERE id = ?', [userId])

// Prévient les gens concernés (mes conversations + mes autres appareils) pour que la photo se mette à jour
const announceAvatar = async (io, userId, v) => {
  const rooms = (await getConversationIds(userId)).map(convRoom)
  io.to([userRoom(userId), ...rooms]).emit('avatar_updated', { userId, v })
}

module.exports = { MAX_BYTES, avatarV, isJpeg, setAvatar, getAvatar, announceAvatar }
