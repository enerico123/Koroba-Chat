const { run } = require('./db')

// Ménage des données qui n'ont plus d'utilité (durées annoncées dans la politique de confidentialité, routes/legal.js)
const purgeOldData = async () => {
  await run(`DELETE FROM reports WHERE handled_at IS NOT NULL AND handled_at < datetime('now', '-90 days')`)
  await run(`DELETE FROM email_tokens WHERE expires_at < datetime('now', '-7 days')`)
}

const startRetention = () => {
  const tick = () => purgeOldData().catch((err) => console.error('Erreur ménage des données :', err.message))
  tick()
  setInterval(tick, 24 * 60 * 60 * 1000).unref()
}

module.exports = { purgeOldData, startRetention }
