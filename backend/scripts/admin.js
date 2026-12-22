#!/usr/bin/env node
// Administration de Koroba-Chat depuis le serveur (pas d'API : seul quelqu'un qui a accès à la machine peut s'en servir).
//
//   sudo koroba-admin list                                 → les comptes
//   sudo koroba-admin storage                              → place prise par les photos des discussions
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

const USAGE = `Commandes :
  list                                       liste les comptes
  storage                                    place prise par les photos (et limite)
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
    const rows = await all('SELECT id, username, email, created_at, last_seen, google_sub, password_set FROM users ORDER BY id')
    if (rows.length === 0) return console.log('Aucun compte.')
    for (const r of rows) {
      const how = r.google_sub ? (r.password_set ? 'Google + mot de passe' : 'Google') : 'mot de passe'
      console.log(`#${r.id}  ${r.username}  <${r.email}>  [${how}]  inscrit ${r.created_at}  vu ${r.last_seen || 'jamais'}`)
    }
    console.log(`${rows.length} compte(s).`)
  },

  async storage() {
    const s = await attachments.stats()
    const fmt = (b) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} Go` : `${(b / 1024 ** 2).toFixed(1)} Mo`)
    console.log(`Photos disponibles : ${s.count} (${fmt(s.bytes)} sur ${fmt(s.quotaBytes)} autorisés, ${Math.round(100 * s.bytes / s.quotaBytes)} %)`)
    console.log(`Photos supprimées pour faire de la place : ${s.expired}`)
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
