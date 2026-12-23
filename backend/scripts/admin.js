#!/usr/bin/env node
// Administration de Koroba-Chat depuis le serveur (pas d'API : seul quelqu'un qui a accès à la machine peut s'en servir).
//
//   sudo koroba-admin list                                 → les comptes
//   sudo koroba-admin reports                              → signalements en attente
//   sudo koroba-admin reports resolve <n°>                 → marquer un signalement comme traité
//   sudo koroba-admin delete-user <pseudo|email|id>        → supprimer un compte (abus)
//   sudo koroba-admin storage                              → place prise par les photos et vocaux des discussions
//   sudo koroba-admin reset-password <pseudo|email|id>     → mot de passe temporaire (affiché une fois)
//   sudo koroba-admin reset-password <…> --password XXXX   → choisir le mot de passe soi-même
//
// En local : node scripts/admin.js <commande> (depuis backend/)
const crypto = require('crypto')
const db = require('../database')
const { run, get, all } = require('../services/db')
const { hashPassword } = require('../auth/hash')
const { isValidPassword } = require('../services/validate')
const attachments = require('../services/attachments')
const { deleteAccount } = require('../services/accountDeletion')

const USAGE = `Commandes :
  list                                       liste les comptes
  storage                                    place prise par les photos et vocaux (et limite)
  reports [resolve <n°>]                     signalements en attente / marquer comme traité
  delete-user <pseudo|email|id>              supprime le compte (mêmes effets que « Supprimer mon compte »)
  reset-password <pseudo|email|id> [--password XXXX]
                                             nouveau mot de passe (temporaire si --password est omis) ;
                                             déconnecte tous les appareils de ce compte`

// Sans caractères ambigus (0/O, 1/l/I) : le mot de passe se dicte facilement
const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const tempPassword = (length = 12) => Array.from({ length }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')

const findUser = async (who) => {
  const byId = /^\d+$/.test(who) ? await get('SELECT * FROM users WHERE id = ?', [Number(who)]) : null
  return byId
    || await get('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [who])
    || await get('SELECT * FROM users WHERE LOWER(email) = LOWER(?)', [who])
}

const commands = {
  async list() {
    const rows = await all('SELECT id, username, email, created_at, last_seen, google_sub, password_set FROM users WHERE deleted_at IS NULL ORDER BY id')
    if (rows.length === 0) return console.log('Aucun compte.')
    for (const r of rows) {
      const how = r.google_sub ? (r.password_set ? 'Google + mot de passe' : 'Google') : 'mot de passe'
      console.log(`#${r.id}  ${r.username}  <${r.email}>  [${how}]  inscrit ${r.created_at}  vu ${r.last_seen || 'jamais'}`)
    }
    console.log(`${rows.length} compte(s).`)
  },

  async reports(args) {
    if (args[0] === 'resolve') {
      const id = Number(args[1])
      if (!Number.isInteger(id)) throw new Error('Indique le numéro du signalement : reports resolve 3')
      const r = await run("UPDATE reports SET handled_at = datetime('now') WHERE id = ? AND handled_at IS NULL", [id])
      return console.log(r.changes ? `Signalement #${id} marqué comme traité.` : `Signalement #${id} introuvable ou déjà traité.`)
    }
    const rows = await all(
      `SELECT r.*, ru.username AS reported, rr.username AS reporter FROM reports r
       JOIN users ru ON ru.id = r.reported_user_id JOIN users rr ON rr.id = r.reporter_id
       WHERE r.handled_at IS NULL ORDER BY r.id`
    )
    if (rows.length === 0) return console.log('Aucun signalement en attente.')
    for (const r of rows) {
      console.log(`#${r.id}  ${r.created_at}  ${r.reporter} a signalé ${r.reported} (compte #${r.reported_user_id})  motif : ${r.reason}`)
      console.log(`     « ${(r.message_content || '(vide)').slice(0, 200)} »${r.has_photo ? '  [photo]' : ''}${r.has_voice ? '  [message vocal]' : ''}${r.gif_url ? `\n     GIF : ${r.gif_url}` : ''}${r.details ? `\n     précision : ${r.details}` : ''}`)
    }
    console.log(`\n${rows.length} en attente. Traiter : « reports resolve <n°> » ; supprimer le compte : « delete-user <pseudo> ».`)
  },

  async 'delete-user'(args) {
    if (!args[0]) throw new Error('Indique le compte : pseudo, email ou id.')
    const user = await findUser(args[0])
    if (!user || user.deleted_at) throw new Error(`Compte introuvable : ${args[0]}`)
    const noop = () => ({ emit() {}, socketsJoin() {}, socketsLeave() {}, disconnectSockets() {} }) // pas de sockets dans cet outil
    await deleteAccount({ to: noop, in: noop }, user.id)
    await run("UPDATE reports SET handled_at = datetime('now') WHERE reported_user_id = ? AND handled_at IS NULL", [user.id])
    console.log(`Compte « ${user.username} » (#${user.id}) supprimé. Ses appareils seront déconnectés d'ici une minute.`)
  },

  async storage() {
    const s = await attachments.stats()
    const fmt = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} Go` : `${(b / 1024 ** 2).toFixed(1)} Mo`)
    console.log(`Photos et vocaux disponibles : ${s.count}, dont ${s.voices} vocaux (${fmt(s.bytes)} sur ${fmt(s.quotaBytes)} autorisés, ${Math.round(100 * s.bytes / s.quotaBytes)} %)`)
    console.log(`Photos et vocaux supprimés pour faire de la place : ${s.expired}`)
    console.log(`Dossier : ${s.dir}`)
  },

  async 'reset-password'(args) {
    const flag = args.indexOf('--password')
    const chosen = flag >= 0 ? args[flag + 1] : null
    const who = (flag >= 0 ? args.filter((a, i) => i !== flag && i !== flag + 1) : args)[0]
    if (!who) throw new Error('Indique le compte : pseudo, email ou id.')
    if (flag >= 0 && !isValidPassword(chosen)) throw new Error('Mot de passe invalide (6 caractères minimum).')

    const user = await findUser(who)
    if (!user) throw new Error(`Compte introuvable : ${who}`)

    const password = chosen || tempPassword()
    await run(
      'UPDATE users SET password = ?, password_set = 1, token_version = token_version + 1 WHERE id = ?',
      [await hashPassword(password), user.id]
    )
    await run('DELETE FROM push_subscriptions WHERE user_id = ?', [user.id])

    console.log(`Mot de passe de « ${user.username} » (#${user.id}) réinitialisé. Tous ses appareils seront déconnectés d'ici une minute.`)
    if (!chosen) {
      console.log(`\n   Mot de passe temporaire : ${password}\n`)
      console.log('Transmets-le à la personne (de préférence en message privé) ; elle pourra le changer dans Profil → Mot de passe.')
    }
  }
}

const main = async () => {
  await db.ready
  const [name, ...args] = process.argv.slice(2)
  if (!name || name === 'help' || name === '--help' || !commands[name]) {
    console.log(USAGE)
    return name && name !== 'help' && name !== '--help' ? 1 : 0
  }
  try {
    await commands[name](args)
    return 0
  } catch (err) {
    console.error(`Erreur : ${err.message}`)
    return 1
  }
}

main().then((code) => process.exit(code))
