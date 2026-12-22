// Notifications push (Web Push) : prévient les appareils même quand l'appli est fermée.
// Les clés VAPID (identité du serveur auprès d'Apple/Google/Mozilla) sont créées au premier démarrage
// et gardées en base : rien à configurer.
const fs = require('fs')
const webpush = require('web-push')
const { run, get, all } = require('./db')

const SUBJECT = process.env.VAPID_SUBJECT || 'https://koroba-chat.duckdns.org'

let vapidPromise = null
const getVapid = () => {
  if (!vapidPromise) {
    vapidPromise = (async () => {
      const rows = await all("SELECT key, value FROM app_settings WHERE key IN ('vapid_public', 'vapid_private')")
      const saved = Object.fromEntries(rows.map(r => [r.key, r.value]))
      if (saved.vapid_public && saved.vapid_private) {
        return { publicKey: saved.vapid_public, privateKey: saved.vapid_private }
      }
      const keys = webpush.generateVAPIDKeys()
      await run("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('vapid_public', ?), ('vapid_private', ?)",
        [keys.publicKey, keys.privateKey])
      // Relecture : si deux démarrages se croisent, tout le monde garde les mêmes clés
      const again = await all("SELECT key, value FROM app_settings WHERE key IN ('vapid_public', 'vapid_private')")
      const final = Object.fromEntries(again.map(r => [r.key, r.value]))
      return { publicKey: final.vapid_public, privateKey: final.vapid_private }
    })()
    vapidPromise.catch(() => { vapidPromise = null })
  }
  return vapidPromise
}

const getPublicKey = async () => (await getVapid()).publicKey

const saveSubscription = async (userId, { endpoint, keys }) => {
  // Un même appareil peut changer de compte : l'abonnement passe au dernier utilisateur connecté
  await run(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    [userId, endpoint, keys.p256dh, keys.auth]
  )
}

// Seul le propriétaire peut retirer son abonnement
const removeSubscription = (userId, endpoint) =>
  run('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', [endpoint, userId])

// Envoi réel. En test, PUSH_LOG_FILE remplace le réseau par un fichier (une ligne JSON par envoi).
const deliver = async (sub, payload) => {
  if (process.env.PUSH_LOG_FILE) {
    fs.appendFileSync(process.env.PUSH_LOG_FILE, JSON.stringify({ endpoint: sub.endpoint, user_id: sub.user_id, payload }) + '\n')
    return
  }
  const vapid = await getVapid()
  await webpush.sendNotification(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload),
    { vapidDetails: { subject: SUBJECT, ...vapid }, TTL: 60 * 60 * 24, urgency: 'high' }
  )
}

// Envoie un payload à tous les appareils des utilisateurs donnés. Ne lève jamais d'erreur :
// une notification ratée ne doit pas empêcher un message de partir.
const sendToUsers = async (userIds, payload) => {
  if (userIds.length === 0) return
  try {
    const subs = await all(
      `SELECT * FROM push_subscriptions WHERE user_id IN (${userIds.map(() => '?').join(',')})`, userIds
    )
    await Promise.all(subs.map(async (sub) => {
      try {
        await deliver(sub, payload)
      } catch (err) {
        // 404 / 410 : l'appareil s'est désabonné ou l'appli a été désinstallée
        if (err.statusCode === 404 || err.statusCode === 410) {
          await run('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {})
        } else {
          console.error('Push échoué :', err.statusCode || err.message)
        }
      }
    }))
  } catch (err) {
    console.error('Erreur push :', err.message)
  }
}

module.exports = { getPublicKey, saveSubscription, removeSubscription, sendToUsers }
