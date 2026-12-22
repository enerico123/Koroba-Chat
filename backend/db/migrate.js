// Système de migrations : applique, dans l'ordre alphabétique, les fichiers backend/migrations/*.sql
// qui n'ont pas encore été appliqués (suivi dans la table schema_migrations).
// Chaque migration s'exécute dans une transaction : tout passe, ou rien ne change.
const fs = require('fs')
const path = require('path')

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations')

const exec = (db, sql) =>
  new Promise((resolve, reject) => db.exec(sql, (err) => (err ? reject(err) : resolve())))

const all = (db, sql) =>
  new Promise((resolve, reject) => db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows))))

const migrate = async (db) => {
  await exec(
    db,
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name       TEXT PRIMARY KEY,
       applied_at DATETIME DEFAULT CURRENT_TIMESTAMP
     )`
  )

  const applied = new Set((await all(db, 'SELECT name FROM schema_migrations')).map(r => r.name))
  const files = fs.readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort()

  for (const file of files) {
    if (applied.has(file)) continue

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8')
    try {
      await exec(
        db,
        `BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES ('${file}');\nCOMMIT;`
      )
      console.log(`Migration appliquée : ${file}`)
    } catch (err) {
      await exec(db, 'ROLLBACK').catch(() => {})
      throw new Error(`Migration ${file} échouée : ${err.message}`)
    }
  }
}

module.exports = { migrate }
