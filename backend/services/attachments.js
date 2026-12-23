const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { run, get, all } = require('./db')

// Photos et vocaux des discussions : fichiers sur le disque (pas dans la base, pour ne pas alourdir les sauvegardes).
// Espace limité : quand le total dépasse le quota, les fichiers les PLUS ANCIENS deviennent indisponibles (fichier supprimé,
// le message reste avec « photo indisponible »).
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'database.db')
const DIR = process.env.ATTACHMENTS_DIR || path.join(path.dirname(DB_PATH), 'attachments')
const MAX_BYTES = 600 * 1024
const MAX_VOICE_BYTES = 6 * 1024 * 1024 // 5 min, même au débit le plus élevé des téléphones
const MAX_VOICE_MS = 5 * 60 * 1000 + 5000 // 5 min + marge d'arrêt
const MAX_SIDE = 10000
const mb = Number(process.env.ATTACHMENTS_MAX_MB)
const QUOTA_BYTES = Math.round((Number.isFinite(mb) && mb > 0 ? mb : 5120) * 1024 * 1024) // 5 Go par défaut
const ORPHAN_MINUTES = 60 // une photo envoyée mais jamais rattachée à un message disparaît après 1 h

fs.mkdirSync(DIR, { recursive: true })

const filePath = (name) => path.join(DIR, path.basename(name))
const unlink = (name) => fs.promises.unlink(filePath(name)).catch((err) => { if (err.code !== 'ENOENT') throw err })

// Les clients envoient un JPEG (recadré et réduit) ; on vérifie la signature du fichier, pas ce qu'il prétend être.
const isJpeg = (buf) =>
  Buffer.isBuffer(buf) && buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9

// Vocal : type reconnu à la signature du fichier (MP4 sur iPhone, WebM ou Ogg ailleurs), ou null
const voiceType = (buf) => {
  if (!Buffer.isBuffer(buf) || buf.length < 64) return null
  if (buf.toString('latin1', 4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: 'm4a' }
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return { mime: 'audio/webm', ext: 'webm' }
  if (buf.toString('latin1', 0, 4) === 'OggS') return { mime: 'audio/ogg', ext: 'ogg' }
  return null
}

const voiceDuration = (value) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 && n <= MAX_VOICE_MS ? n : null
}

// « 12,40,100 » → même texte s'il est valable (1 à 64 valeurs de 0 à 100), sinon null
const cleanPeaks = (value) =>
  typeof value === 'string' && /^\d{1,3}(,\d{1,3}){0,63}$/.test(value) && value.split(',').every((n) => Number(n) <= 100) ? value : null

// Vocal tel que le voient les clients
const shapeVoice = ({ id, duration, peaks, available }) => ({ id, duration, peaks: peaks ? peaks.split(',').map(Number) : [], available: !!available })

const dimension = (value) => {
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n > 0 && n <= MAX_SIDE ? n : null
}

// Rend une photo indisponible : fichier supprimé, la ligne reste (le message affichera « indisponible »)
const expire = async (row) => {
  await unlink(row.file)
  await run('UPDATE attachments SET available = 0 WHERE id = ?', [row.id])
}

// Dépasse le quota ? On retire les plus anciennes jusqu'à repasser dessous.
let trimming = Promise.resolve()
const enforceQuota = () => {
  trimming = trimming.then(async () => {
    let { total } = await get('SELECT COALESCE(SUM(size), 0) AS total FROM attachments WHERE available = 1')
    while (total > QUOTA_BYTES) {
      const oldest = await get('SELECT id, file, size FROM attachments WHERE available = 1 ORDER BY id LIMIT 1')
      if (!oldest) break
      await expire(oldest)
      total -= oldest.size
    }
  }).catch((err) => console.error('Erreur quota photos :', err.message))
  return trimming
}

const store = async ({ conversationId, uploaderId, buffer, ext, kind, mime = null, width = null, height = null, duration = null, peaks = null }) => {
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`
  await fs.promises.writeFile(filePath(name), buffer, { flag: 'wx' })
  let inserted
  try {
    inserted = await run(
      'INSERT INTO attachments (conversation_id, uploader_id, file, size, kind, mime, width, height, duration, peaks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [conversationId, uploaderId, name, buffer.length, kind, mime, width, height, duration, peaks]
    )
  } catch (err) {
    await unlink(name).catch(() => {})
    throw err
  }
  await enforceQuota()
  return find(inserted.lastID)
}

const save = async ({ width, height, ...file }) => {
  const row = await store({ ...file, ext: 'jpg', kind: 'photo', width: dimension(width), height: dimension(height) })
  return { id: row.id, width: row.width, height: row.height, available: row.available }
}

const saveVoice = async ({ type, ...file }) => shapeVoice(await store({ ...file, ...type, kind: 'voice' }))

const find = (id) => get('SELECT * FROM attachments WHERE id = ?', [id])

// Message supprimé : sa photo ou son vocal disparaît aussi
const expireForMessage = async (messageId) => {
  const row = await get('SELECT id, file FROM attachments WHERE message_id = ? AND available = 1', [messageId])
  if (row) await expire(row)
}

// Compte supprimé : toutes les photos qu'il a envoyées (fichiers effacés ; les lignes des photos jamais publiées aussi)
const expireForUser = async (userId) => {
  const rows = await all('SELECT id, file, message_id FROM attachments WHERE uploader_id = ?', [userId])
  for (const row of rows) {
    await unlink(row.file)
    if (row.message_id) await run('UPDATE attachments SET available = 0 WHERE id = ?', [row.id])
    else await run('DELETE FROM attachments WHERE id = ?', [row.id])
  }
}

// Discussion supprimée : toutes ses photos et leurs lignes
const removeForConversation = async (conversationId) => {
  const rows = await all('SELECT file FROM attachments WHERE conversation_id = ?', [conversationId])
  for (const row of rows) await unlink(row.file)
  await run('DELETE FROM attachments WHERE conversation_id = ?', [conversationId])
}

// Photos envoyées mais jamais rattachées à un message (envoi abandonné) : nettoyées
const purgeOrphans = async () => {
  const rows = await all(
    `SELECT id, file FROM attachments WHERE message_id IS NULL AND created_at < datetime('now', ?)`,
    [`-${ORPHAN_MINUTES} minutes`]
  )
  for (const row of rows) {
    await unlink(row.file)
    await run('DELETE FROM attachments WHERE id = ?', [row.id])
  }
}

const stats = async () => {
  const row = await get(
    `SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes, COALESCE(SUM(kind = 'voice'), 0) AS voices FROM attachments WHERE available = 1`
  )
  const gone = await get('SELECT COUNT(*) AS count FROM attachments WHERE available = 0 AND message_id IS NOT NULL')
  return { dir: DIR, quotaBytes: QUOTA_BYTES, count: row.count, voices: row.voices, bytes: row.bytes, expired: gone.count }
}

// Ménage au démarrage puis chaque heure
const startCleanup = () => {
  const tick = () => purgeOrphans().then(enforceQuota).catch((err) => console.error('Erreur nettoyage photos :', err.message))
  tick()
  setInterval(tick, 60 * 60 * 1000).unref()
}

module.exports = {
  DIR, MAX_BYTES, MAX_VOICE_BYTES, QUOTA_BYTES, isJpeg, voiceType, voiceDuration, cleanPeaks, shapeVoice, filePath, save, saveVoice, find, expireForMessage, expireForUser, removeForConversation,
  purgeOrphans, enforceQuota, stats, startCleanup
}
