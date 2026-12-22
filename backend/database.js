require('dotenv').config()
const path = require('path')
const sqlite3 = require('sqlite3').verbose()
const { migrate } = require('./db/migrate')

// DB_PATH permet d'utiliser une autre base (ex: tests). Par défaut : backend/database.db
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'database.db')

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error('Erreur connexion DB:', err.message)
  } else {
    console.log('Base de données connectée ✅')
  }
})

// Tables de base (créées si elles n'existent pas). Toute évolution du schéma
// passe ensuite par un fichier dans backend/migrations/ (voir db/migrate.js).
const BASE_SCHEMA = `
  PRAGMA foreign_keys = OFF;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT    UNIQUE NOT NULL,
    email       TEXT    UNIQUE NOT NULL,
    password    TEXT    NOT NULL,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_seen   DATETIME,
    is_online   BOOLEAN DEFAULT FALSE
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT,
    is_group    BOOLEAN DEFAULT FALSE,
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by  INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS conversation_members (
    conversation_id INTEGER REFERENCES conversations(id),
    user_id         INTEGER REFERENCES users(id),
    joined_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_admin        BOOLEAN DEFAULT FALSE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id  INTEGER REFERENCES conversations(id),
    sender_id        INTEGER REFERENCES users(id),
    content          TEXT NOT NULL,
    created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
    edited_at        DATETIME,
    is_deleted       BOOLEAN DEFAULT FALSE,
    reply_to         INTEGER REFERENCES messages(id)
  );

  CREATE TABLE IF NOT EXISTS message_status (
    message_id  INTEGER REFERENCES messages(id),
    user_id     INTEGER REFERENCES users(id),
    seen_at     DATETIME
  );
`

// Le serveur attend db.ready avant d'accepter des connexions
db.ready = new Promise((resolve, reject) => {
  db.exec(BASE_SCHEMA, (err) => (err ? reject(err) : resolve()))
}).then(() => migrate(db))

module.exports = db
