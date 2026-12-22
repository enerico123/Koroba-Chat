const { all, get } = require('./db')
const { avatarV } = require('./avatars')
const { userRoom } = require('./rooms')

// Les personnes que j'ai bloquées
const listBlocked = (userId) =>
  all(
    `SELECT u.id, u.username, ${avatarV('u')} AS avatar_v FROM user_blocks b JOIN users u ON u.id = b.blocked_id
     WHERE b.blocker_id = ? ORDER BY LOWER(u.username)`,
    [userId]
  )

// true si l'un des deux a bloqué l'autre
const isBlockedEitherWay = async (a, b) =>
  !!(await get(
    'SELECT 1 AS found FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
    [a, b, b, a]
  ))

// Prévient mes autres appareils que ma liste de blocages a changé
const announceBlocks = async (io, userId) =>
  io.to(userRoom(userId)).emit('blocks_updated', await listBlocked(userId))

module.exports = { listBlocked, isBlockedEitherWay, announceBlocks }
