// Vérifie que les migrations s'appliquent sur une base "ancienne" (avec des doublons) sans rien perdre.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const sqlite3 = require('sqlite3')
const { migrate } = require('../db/migrate')

const open = (file) => new sqlite3.Database(file)
const exec = (db, sql) => new Promise((res, rej) => db.exec(sql, e => (e ? rej(e) : res())))
const all = (db, sql) => new Promise((res, rej) => db.all(sql, (e, r) => (e ? rej(e) : res(r))))
const close = (db) => new Promise(res => db.close(res))

test('les migrations nettoient les doublons et sont rejouables', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koroba-mig-'))
  const db = open(path.join(dir, 'old.db'))

  await exec(db, `
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT, email TEXT, password TEXT);
    CREATE TABLE conversations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, is_group BOOLEAN, created_by INTEGER);
    CREATE TABLE conversation_members (conversation_id INTEGER, user_id INTEGER, joined_at DATETIME, is_admin BOOLEAN DEFAULT FALSE);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id INTEGER, sender_id INTEGER, content TEXT);
    INSERT INTO users (username, email, password) VALUES ('a','a@a.a','x'), ('b','b@b.b','x');
    INSERT INTO conversations (name, is_group, created_by) VALUES ('g', 1, 1);
    INSERT INTO conversation_members (conversation_id, user_id) VALUES (1,1), (1,2), (1,2), (1,2);
    INSERT INTO messages (conversation_id, sender_id, content) VALUES (1,1,'hello');
  `)

  await migrate(db)
  await migrate(db) // rejouer ne doit rien changer ni échouer

  const members = await all(db, 'SELECT user_id FROM conversation_members ORDER BY user_id')
  assert.deepEqual(members.map(m => m.user_id), [1, 2]) // doublons supprimés
  assert.equal((await all(db, 'SELECT * FROM messages')).length, 1) // messages intacts
  await assert.rejects(exec(db, 'INSERT INTO conversation_members (conversation_id, user_id) VALUES (1,2)')) // doublon désormais interdit

  const done = await all(db, 'SELECT name FROM schema_migrations')
  assert.ok(done.length >= 1)

  await close(db)
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})
