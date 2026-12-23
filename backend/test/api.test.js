// Tests d'intégration : lance un vrai serveur sur un port et une base temporaires.
// Lancer : npm test (depuis backend/)
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')
const { io } = require('socket.io-client')

const PORT = 3100 + Math.floor(Math.random() * 500)
const BASE = `http://localhost:${PORT}`
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'koroba-test-'))
let server
const sockets = []

const call = async (method, url, { token, body } = {}) => {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  })
  return { status: res.status, data: await res.json() }
}

const register = async (name) => {
  const { status, data } = await call('POST', '/auth/register', {
    body: { username: name, email: `${name}@test.com`, password: 'secret123' }
  })
  assert.equal(status, 201)
  return data // { token, userId, username }
}

const connect = (token) =>
  new Promise((resolve, reject) => {
    const s = io(BASE, { auth: { token }, forceNew: true })
    sockets.push(s)
    s.on('connect', () => setTimeout(() => resolve(s), 100)) // laisse le serveur joindre les rooms
    s.on('connect_error', reject)
  })

const waitFor = (socket, event, ms = 1500) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout: ${event}`)), ms)
    socket.once(event, (payload) => { clearTimeout(t); resolve(payload) })
  })

// true si l'événement n'arrive PAS pendant ms
const staysSilent = (socket, event, ms = 400) =>
  new Promise((resolve) => {
    const handler = () => resolve(false)
    socket.once(event, handler)
    setTimeout(() => { socket.off(event, handler); resolve(true) }, ms)
  })

const emitAck = (socket, event, payload) =>
  new Promise((resolve) => socket.emit(event, payload, resolve))

before(async () => {
  server = spawn(process.execPath, ['--require', path.join(__dirname, 'helpers', 'mock-google.js'), 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env, PORT, DB_PATH: path.join(tmpDir, 'test.db'), JWT_SECRET: 'test-secret',
      PUSH_LOG_FILE: path.join(tmpDir, 'push.log'), SESSION_CHECK_MS: '400', GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com', LOGIN_RATE_MAX: '5', SUPPORT_EMAIL: 'contact@koroba.test', GIPHY_API_KEY: 'test-giphy', MAIL_LOG_FILE: path.join(tmpDir, 'mail.log'), APP_URL: 'https://koroba.test', FORGOT_RATE_MAX: '100', PASSWORD_RATE_MAX: '1000', ATTACHMENTS_MAX_MB: '1',  REGISTER_RATE_MAX: '1000', API_RATE_MAX: '100000'
    }
  })
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes('Serveur lancé') && resolve())
    server.once('exit', (code) => reject(new Error(`serveur arrêté (${code})`)))
    setTimeout(() => reject(new Error('serveur trop long à démarrer')), 8000)
  })
})

after(async () => {
  sockets.forEach(s => s.disconnect())
  // Attendre l'arrêt du serveur : sous Windows la base reste verrouillée tant qu'il tourne
  await new Promise((resolve) => { server.once('exit', resolve); server.kill() })
  fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('auth : validation, doublons, messages de login', async () => {
  const bad = await call('POST', '/auth/register', { body: { username: 'x', email: 'nope', password: '1' } })
  assert.equal(bad.status, 400)

  await register('alice')
  const dupName = await call('POST', '/auth/register', { body: { username: 'ALICE', email: 'other@test.com', password: 'secret123' } })
  assert.equal(dupName.status, 400) // pseudo pris, même en changeant la casse

  const noUser = await call('POST', '/auth/login', { body: { email: 'ghost@test.com', password: 'secret123' } })
  const badPwd = await call('POST', '/auth/login', { body: { email: 'alice@test.com', password: 'wrong-pass' } })
  assert.equal(noUser.status, 400)
  assert.equal(noUser.data.error, badPwd.data.error) // pas de fuite sur l'existence du compte

  const ok = await call('POST', '/auth/login', { body: { email: 'ALICE@test.com', password: 'secret123' } })
  assert.equal(ok.status, 200)
})

test('routes protégées sans token ou avec un faux token', async () => {
  assert.equal((await call('GET', '/conversations')).status, 401)
  assert.equal((await call('GET', '/conversations', { token: 'faux' })).status, 401)
  await assert.rejects(connect('faux'))
})

test('un non-membre ne peut ni lire, ni écrire, ni écouter une conversation', async () => {
  const a = await register('owner')
  const b = await register('member')
  const c = await register('intruder')

  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'secret', members: [] } })).data
  await call('POST', `/conversations/${conv.id}/members`, { token: a.token, body: { userId: b.userId } })

  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const sc = await connect(c.token)

  // REST
  assert.equal((await call('GET', `/messages/${conv.id}`, { token: c.token })).status, 403)
  const rest = await call('POST', '/messages', { token: c.token, body: { conversationId: conv.id, content: 'hack' } })
  assert.equal(rest.status, 403)
  const add = await call('POST', `/conversations/${conv.id}/members`, { token: c.token, body: { userId: c.userId } })
  assert.equal(add.status, 404)

  // Socket : join + send refusés
  assert.equal((await emitAck(sc, 'join_conversation', conv.id)).ok, false)
  assert.equal((await emitAck(sc, 'send_message', { conversationId: conv.id, content: 'hack' })).ok, false)

  // Un message légitime arrive aux membres, jamais à l'intrus
  const gotA = waitFor(sa, 'new_message')
  const gotB = waitFor(sb, 'new_message')
  const silentC = staysSilent(sc, 'new_message')
  const ack = await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'bonjour' })
  assert.equal(ack.ok, true)
  assert.equal((await gotA).content, 'bonjour')
  const msgB = await gotB
  assert.equal(msgB.username, 'owner')
  assert.equal(msgB.conversationId, conv.id)
  assert.equal(await silentC, true)

  // L'historique est lisible par les membres, pas par l'intrus
  const history = await call('GET', `/messages/${conv.id}`, { token: b.token })
  assert.equal(history.status, 200)
  const texts = (Array.isArray(history.data) ? history.data : history.data.messages).filter(m => m.type === 'text')
  assert.equal(texts.length, 1)
})

test('ajout de membre : temps réel, doublon, user inconnu', async () => {
  const a = await register('admin1')
  const b = await register('newbie')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'team' } })).data

  const sb = await connect(b.token)
  const notified = waitFor(sb, 'added_to_conversation')
  const added = await call('POST', `/conversations/${conv.id}/members`, { token: a.token, body: { userId: b.userId } })
  assert.equal(added.status, 201)
  assert.equal((await notified).conversationId, conv.id)

  const dup = await call('POST', `/conversations/${conv.id}/members`, { token: a.token, body: { userId: b.userId } })
  assert.equal(dup.status, 400)
  const ghost = await call('POST', `/conversations/${conv.id}/members`, { token: a.token, body: { userId: 99999 } })
  assert.equal(ghost.status, 404)

  // Le nouveau membre reçoit les messages SANS avoir à rejoindre la room lui-même
  const sa = await connect(a.token)
  const got = waitFor(sb, 'new_message')
  await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'bienvenue' })
  assert.equal((await got).content, 'bienvenue')
})

test('POST /messages diffuse en temps réel et valide le contenu', async () => {
  const a = await register('rest1')
  const b = await register('rest2')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'rest', members: [b.userId] } })).data

  const sb = await connect(b.token)
  const got = waitFor(sb, 'new_message')
  const res = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: '  salut  ' } })
  assert.equal(res.status, 201)
  assert.equal((await got).content, 'salut') // trim

  const empty = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: '   ' } })
  assert.equal(empty.status, 400)
  const huge = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'x'.repeat(2001) } })
  assert.equal(huge.status, 400)
})

test('profils : email privé, modification réservée au propriétaire', async () => {
  const a = await register('prof1')
  const b = await register('prof2')

  const own = await call('GET', `/users/${a.userId}`, { token: a.token })
  assert.equal(own.data.email, 'prof1@test.com')
  const other = await call('GET', `/users/${a.userId}`, { token: b.token })
  assert.equal(other.data.email, undefined)

  assert.equal((await call('PUT', `/users/${a.userId}`, { token: b.token, body: { username: 'pwned' } })).status, 403)
  assert.equal((await call('PUT', `/users/${b.userId}`, { token: b.token, body: { username: 'prof1' } })).status, 409)
  assert.equal((await call('PUT', `/users/${b.userId}`, { token: b.token, body: { username: 'prof2bis' } })).status, 200)
})

test('un utilisateur qui spamme des messages est ralenti', async () => {
  const a = await register('spammer')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'spam' } })).data
  const sa = await connect(a.token)

  let refuses = 0
  for (let i = 0; i < 30; i++) {
    const r = await emitAck(sa, 'send_message', { conversationId: conv.id, content: `m${i}` })
    if (!r.ok) refuses++
  }
  assert.ok(refuses > 0, 'au moins un message doit être refusé')
})

test('CORS : aucune origine autorisée par défaut', async () => {
  const res = await fetch(BASE + '/', { headers: { Origin: 'https://evil.example' } })
  assert.equal(res.headers.get('access-control-allow-origin'), null)
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff') // helmet actif
})

// À placer APRÈS tous les tests qui se connectent (login) : il épuise la limite de tentatives de l'IP locale
test('connexion : trop d\'échecs → 429', async () => {
  let bloque = false
  for (let i = 0; i < 10 && !bloque; i++) {
    const r = await call('POST', '/auth/login', { body: { email: 'alice@test.com', password: 'mauvais-mdp' } })
    bloque = r.status === 429
  }
  assert.ok(bloque, 'le serveur doit finir par répondre 429')
})

test('non lus : compteur, dernier message, marquer comme lu', async () => {
  const a = await register('unread_a')
  const b = await register('unread_b')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'nl', members: [b.userId] } })).data
  const sa = await connect(a.token)

  const list0 = (await call('GET', '/conversations', { token: b.token })).data
  assert.equal(list0[0].unread_count, 0)
  assert.equal(list0[0].last_message, null)

  for (const text of ['un', 'deux', 'trois']) {
    await emitAck(sa, 'send_message', { conversationId: conv.id, content: text })
  }

  const listB = (await call('GET', '/conversations', { token: b.token })).data
  assert.equal(listB[0].unread_count, 3)
  assert.equal(listB[0].last_message.content, 'trois')
  assert.equal(listB[0].last_message.username, 'unread_a')

  // L'expéditeur n'a pas de non lu pour ses propres messages
  assert.equal((await call('GET', '/conversations', { token: a.token })).data[0].unread_count, 0)

  // B lit jusqu'au 2e message → il en reste 1
  const msgs = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  const arr = Array.isArray(msgs) ? msgs : msgs.messages
  await call('POST', `/conversations/${conv.id}/read`, { token: b.token, body: { messageId: arr[1].id } })
  assert.equal((await call('GET', '/conversations', { token: b.token })).data[0].unread_count, 1)

  // Le curseur ne recule jamais
  await call('POST', `/conversations/${conv.id}/read`, { token: b.token, body: { messageId: arr[0].id } })
  assert.equal((await call('GET', '/conversations', { token: b.token })).data[0].unread_count, 1)

  // Tout lire, avec notification temps réel sur ses autres appareils
  const sb = await connect(b.token)
  const synced = waitFor(sb, 'conversation_read')
  const receipt = waitFor(sa, 'read_receipt')
  await call('POST', `/conversations/${conv.id}/read`, { token: b.token })
  assert.equal((await synced).conversationId, conv.id)
  assert.equal((await receipt).userId, b.userId)
  assert.equal((await call('GET', '/conversations', { token: b.token })).data[0].unread_count, 0)

  // Un membre ajouté plus tard ne voit pas l'historique comme "non lu"
  const late = await register('unread_late')
  await call('POST', `/conversations/${conv.id}/members`, { token: a.token, body: { userId: late.userId } })
  assert.equal((await call('GET', '/conversations', { token: late.token })).data[0].unread_count, 0)

  // Un non-membre ne peut pas toucher au curseur
  const c = await register('unread_c')
  assert.equal((await call('POST', `/conversations/${conv.id}/read`, { token: c.token })).status, 404)

  // Répondre = avoir lu : le compteur de B reste à 0 après son propre message
  await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'quatre' })
  assert.equal((await call('GET', '/conversations', { token: b.token })).data[0].unread_count, 1)
  const sb2 = await emitAck(sb, 'send_message', { conversationId: conv.id, content: 'réponse' })
  assert.equal(sb2.ok, true)
  assert.equal((await call('GET', '/conversations', { token: b.token })).data[0].unread_count, 0)
})

test('présence : en ligne / hors ligne, plusieurs appareils, snapshot', async () => {
  const a = await register('pres_a')
  const b = await register('pres_b')
  await call('POST', '/conversations', { token: a.token, body: { name: 'presence', members: [b.userId] } })
  const stranger = await register('pres_stranger')

  const sb = await connect(b.token)
  const sStranger = await connect(stranger.token)
  const strangerSilent = staysSilent(sStranger, 'presence', 700)

  // A se connecte → B est prévenu, l'inconnu non
  const online = waitFor(sb, 'presence')
  const sa1 = await connect(a.token)
  assert.deepEqual(await online, { userId: a.userId, online: true, last_seen: null })

  // Un 2e appareil de A ne change rien ; en fermer un seul non plus
  const silentB = staysSilent(sb, 'presence', 500)
  const sa2 = await connect(a.token)
  sa1.disconnect()
  assert.equal(await silentB, true)

  // Un nouveau client reçoit l'état actuel de ses contacts
  const sb2 = io(BASE, { auth: { token: b.token }, forceNew: true })
  sockets.push(sb2)
  const snapshot = await waitFor(sb2, 'presence_snapshot')
  assert.deepEqual(snapshot.online, [a.userId])

  // Dernier appareil fermé → hors ligne avec "vu pour la dernière fois"
  const offline = waitFor(sb, 'presence')
  sa2.disconnect()
  const evt = await offline
  assert.equal(evt.userId, a.userId)
  assert.equal(evt.online, false)
  assert.ok(evt.last_seen)

  assert.equal(await strangerSilent, true)
})

test('« écrit… » : relayé aux membres uniquement', async () => {
  const a = await register('type_a')
  const b = await register('type_b')
  const c = await register('type_c')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'typing', members: [b.userId] } })).data
  const other = (await call('POST', '/conversations', { token: c.token, body: { name: 'autre' } })).data

  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const sc = await connect(c.token)

  const got = waitFor(sb, 'typing')
  const aSilent = staysSilent(sa, 'typing')
  const cSilent = staysSilent(sc, 'typing')
  sa.emit('typing', { conversationId: conv.id, isTyping: true })
  const evt = await got
  assert.deepEqual(evt, { conversationId: conv.id, userId: a.userId, username: 'type_a', isTyping: true })
  assert.equal(await aSilent, true) // pas d'écho à l'auteur
  assert.equal(await cSilent, true) // ni à un non-membre

  // Un non-membre ne peut pas signaler une frappe dans une conversation qui n'est pas la sienne
  const bSilent = staysSilent(sb, 'typing')
  sc.emit('typing', { conversationId: conv.id, isTyping: true })
  assert.equal(await bSilent, true)
  assert.ok(other.id)
})

test('discussions privées : création unique, vue de chaque côté, temps réel', async () => {
  const a = await register('dm_a')
  const b = await register('dm_b')
  const c = await register('dm_c')

  const sb = await connect(b.token)
  const notified = waitFor(sb, 'added_to_conversation')
  const created = await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })
  assert.equal(created.status, 201)
  assert.equal(created.data.is_group, false)
  assert.equal(created.data.name, null)
  assert.equal(created.data.other_user.username, 'dm_b')
  assert.equal((await notified).conversationId, created.data.id)

  // Redemander la même discussion (même dans l'autre sens) renvoie l'existante
  const again = await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })
  const reverse = await call('POST', '/conversations', { token: b.token, body: { is_group: false, members: [a.userId] } })
  assert.equal(again.status, 200)
  assert.equal(again.data.id, created.data.id)
  assert.equal(reverse.data.id, created.data.id)
  assert.equal(reverse.data.other_user.username, 'dm_a') // chacun voit l'AUTRE

  // Simultané : une seule conversation créée
  const [r1, r2] = await Promise.all([
    call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [c.userId] } }),
    call('POST', '/conversations', { token: c.token, body: { is_group: false, members: [a.userId] } })
  ])
  assert.equal(r1.data.id, r2.data.id)

  // Règles : exactement un autre membre, pas soi-même, pas d'ajout de membre
  assert.equal((await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [] } })).status, 400)
  assert.equal((await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [a.userId] } })).status, 400)
  assert.equal((await call('POST', `/conversations/${created.data.id}/members`, { token: a.token, body: { userId: c.userId } })).status, 400)

  // Contacts : seulement les gens avec qui on partage une conversation
  const contacts = (await call('GET', '/users/contacts', { token: a.token })).data
  assert.deepEqual(contacts.map(u => u.username).sort(), ['dm_b', 'dm_c'])
  assert.deepEqual((await call('GET', '/users/contacts', { token: b.token })).data.map(u => u.username), ['dm_a'])

  // Les messages passent bien
  const sa = await connect(a.token)
  const got = waitFor(sb, 'new_message')
  await emitAck(sa, 'send_message', { conversationId: created.data.id, content: 'salut en privé' })
  assert.equal((await got).content, 'salut en privé')
})

test('membres : rôles admin, ajout/retrait, quitter, messages système', async () => {
  const a = await register('mem_a') // créateur = admin
  const b = await register('mem_b')
  const c = await register('mem_c')
  const d = await register('mem_d')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'équipe', members: [b.userId] } })).data
  const url = (suffix = '') => `/conversations/${conv.id}/members${suffix}`

  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const sc = await connect(c.token)

  // Liste des membres (admin en premier), réservée aux membres
  const list = (await call('GET', url(), { token: b.token })).data
  assert.deepEqual(list.map(m => [m.username, m.is_admin]), [['mem_a', true], ['mem_b', false]])
  assert.equal(list[0].is_creator, true)
  assert.equal((await call('GET', url(), { token: c.token })).status, 404)

  // Un simple membre ne peut ni ajouter, ni retirer, ni renommer, ni promouvoir
  assert.equal((await call('POST', url(), { token: b.token, body: { userId: c.userId } })).status, 403)
  assert.equal((await call('DELETE', url(`/${a.userId}`), { token: b.token })).status, 403)
  assert.equal((await call('PATCH', `/conversations/${conv.id}`, { token: b.token, body: { name: 'pirate' } })).status, 403)
  assert.equal((await call('PUT', url(`/${b.userId}`), { token: b.token, body: { is_admin: true } })).status, 403)

  // L'admin ajoute C : message système diffusé, C rejoint la room
  const sysMsg = waitFor(sb, 'new_message')
  const added = waitFor(sc, 'added_to_conversation')
  assert.equal((await call('POST', url(), { token: a.token, body: { userId: c.userId } })).status, 201)
  const sys = await sysMsg
  assert.equal(sys.type, 'system')
  assert.equal(sys.content, 'mem_a a ajouté mem_c')
  await added

  // Les messages système ne comptent pas comme "non lus"
  const unreadB = (await call('GET', '/conversations', { token: b.token })).data.find(x => x.id === conv.id)
  assert.equal(unreadB.unread_count, 0)

  // Renommer
  const renamed = await call('PATCH', `/conversations/${conv.id}`, { token: a.token, body: { name: 'les copains' } })
  assert.equal(renamed.data.name, 'les copains')

  // Promouvoir B ; on ne retire pas un admin ; le créateur ne peut pas être rétrogradé par un autre
  assert.equal((await call('PUT', url(`/${b.userId}`), { token: a.token, body: { is_admin: true } })).status, 200)
  assert.equal((await call('DELETE', url(`/${b.userId}`), { token: a.token })).status, 400)
  assert.equal((await call('PUT', url(`/${a.userId}`), { token: b.token, body: { is_admin: false } })).status, 403)
  assert.equal((await call('PUT', url(`/${b.userId}`), { token: a.token, body: { is_admin: false } })).status, 200)

  // Retirer C : il reçoit l'événement et n'écoute plus la conversation
  const removed = waitFor(sc, 'removed_from_conversation')
  assert.equal((await call('DELETE', url(`/${c.userId}`), { token: a.token })).status, 200)
  assert.equal((await removed).conversationId, conv.id)
  const cSilent = staysSilent(sc, 'new_message')
  await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'C ne doit rien voir' })
  assert.equal(await cSilent, true)
  assert.equal((await call('GET', `/messages/${conv.id}`, { token: c.token })).status, 403)

  // Quitter : A (seul admin) part → B hérite des droits
  assert.equal((await call('POST', `/conversations/${conv.id}/leave`, { token: a.token })).status, 200)
  const afterLeave = (await call('GET', url(), { token: b.token })).data
  assert.deepEqual(afterLeave.map(m => [m.username, m.is_admin]), [['mem_b', true]])
  const history = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  const msgs = Array.isArray(history) ? history : history.messages
  assert.ok(msgs.some(m => m.content === 'mem_a a quitté le groupe'))
  assert.ok(msgs.some(m => m.content === 'mem_b est maintenant admin'))

  // Le dernier qui part fait disparaître le groupe
  assert.equal((await call('POST', `/conversations/${conv.id}/leave`, { token: b.token })).status, 200)
  assert.equal((await call('GET', '/conversations', { token: b.token })).data.some(x => x.id === conv.id), false)

  // Une discussion privée ne se quitte pas et n'a pas de gestion de membres
  const dm = (await call('POST', '/conversations', { token: c.token, body: { is_group: false, members: [d.userId] } })).data
  assert.equal((await call('POST', `/conversations/${dm.id}/leave`, { token: c.token })).status, 400)
  assert.equal((await call('POST', `/conversations/${dm.id}/members`, { token: c.token, body: { userId: a.userId } })).status, 400)
})

test('messages : réponse, modification, suppression', async () => {
  const a = await register('edit_a') // admin du groupe
  const b = await register('edit_b')
  const c = await register('edit_c') // étranger
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'edit', members: [b.userId] } })).data
  const other = (await call('POST', '/conversations', { token: c.token, body: { name: 'ailleurs' } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)

  const first = (await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'message original' })).message
  assert.equal(first.reply_to, null)
  assert.equal(first.is_deleted, false)

  // Réponse : citation renvoyée, et uniquement dans la même conversation
  const reply = (await emitAck(sb, 'send_message', { conversationId: conv.id, content: 'je réponds', replyTo: first.id })).message
  assert.equal(reply.reply_to.id, first.id)
  assert.equal(reply.reply_to.username, 'edit_a')
  assert.equal(reply.reply_to.content, 'message original')
  const sc = await connect(c.token)
  const foreign = (await emitAck(sc, 'send_message', { conversationId: other.id, content: 'x', replyTo: first.id }))
  assert.equal(foreign.ok, false) // cite un message d'une autre conversation → refusé

  // Modifier : seulement le sien, diffusé en direct, marqué "modifié"
  const updated = waitFor(sa, 'message_updated')
  const edited = await call('PATCH', `/messages/${reply.id}`, { token: b.token, body: { content: 'je réponds (corrigé)' } })
  assert.equal(edited.status, 200)
  const evt = await updated
  assert.equal(evt.content, 'je réponds (corrigé)')
  assert.ok(evt.edited_at)
  assert.equal((await call('PATCH', `/messages/${reply.id}`, { token: a.token, body: { content: 'piraté' } })).status, 403)
  assert.equal((await call('PATCH', `/messages/${reply.id}`, { token: c.token, body: { content: 'piraté' } })).status, 404)
  assert.equal((await call('PATCH', `/messages/${reply.id}`, { token: b.token, body: { content: '   ' } })).status, 400)

  // L'historique reflète la modification et la citation
  const history = (await call('GET', `/messages/${conv.id}`, { token: a.token })).data
  const arr = Array.isArray(history) ? history : history.messages
  assert.equal(arr.find(m => m.id === reply.id).content, 'je réponds (corrigé)')

  // Supprimer : un membre ne supprime pas le message d'un autre ; l'admin oui ; contenu effacé
  assert.equal((await call('DELETE', `/messages/${first.id}`, { token: b.token })).status, 403)
  assert.equal((await call('DELETE', `/messages/${first.id}`, { token: c.token })).status, 404)
  const gone = waitFor(sb, 'message_deleted')
  assert.equal((await call('DELETE', `/messages/${first.id}`, { token: a.token })).status, 200)
  assert.deepEqual(await gone, { id: first.id, conversationId: conv.id })

  const after = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  const arr2 = Array.isArray(after) ? after : after.messages
  const tomb = arr2.find(m => m.id === first.id)
  assert.equal(tomb.is_deleted, true)
  assert.equal(tomb.content, null)
  assert.equal(arr2.find(m => m.id === reply.id).reply_to.is_deleted, true) // la citation devient "supprimé"
  assert.equal(arr2.find(m => m.id === reply.id).reply_to.content, null)

  // Un message supprimé ne se modifie plus
  assert.equal((await call('PATCH', `/messages/${first.id}`, { token: a.token, body: { content: 'ressuscité' } })).status, 400)
})

test('réactions : poser / retirer, temps réel, validation, droits', async () => {
  const a = await register('react_a')
  const b = await register('react_b')
  const c = await register('react_c')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'emoji', members: [b.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const msg = (await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'réagissez !' })).message
  assert.deepEqual(msg.reactions, [])

  // B pose 👍 : A le voit en direct
  const seen = waitFor(sa, 'reaction_updated')
  const r1 = await call('POST', `/messages/${msg.id}/reactions`, { token: b.token, body: { emoji: '👍' } })
  assert.equal(r1.status, 200)
  assert.deepEqual((await seen).reactions, [{ emoji: '👍', user_ids: [b.userId] }])

  // A pose aussi 👍 et ❤️ ; B retire son 👍 en la reposant
  await call('POST', `/messages/${msg.id}/reactions`, { token: a.token, body: { emoji: '👍' } })
  await call('POST', `/messages/${msg.id}/reactions`, { token: a.token, body: { emoji: '❤️' } })
  const r2 = await call('POST', `/messages/${msg.id}/reactions`, { token: b.token, body: { emoji: '👍' } })
  assert.deepEqual(r2.data.reactions, [{ emoji: '👍', user_ids: [a.userId] }, { emoji: '❤️', user_ids: [a.userId] }])

  // Emojis composés acceptés ; texte et n'importe quoi refusés
  for (const emoji of ['👍🏽', '🇫🇷', '👨‍👩‍👧']) {
    assert.equal((await call('POST', `/messages/${msg.id}/reactions`, { token: b.token, body: { emoji } })).status, 200)
  }
  for (const emoji of ['a', 'hello', '👍👍', '', '<script>', 42, null]) {
    assert.equal((await call('POST', `/messages/${msg.id}/reactions`, { token: b.token, body: { emoji } })).status, 400)
  }

  // Un étranger ne voit ni ne réagit ; l'historique contient les réactions
  assert.equal((await call('POST', `/messages/${msg.id}/reactions`, { token: c.token, body: { emoji: '👍' } })).status, 404)
  const history = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  const arr = Array.isArray(history) ? history : history.messages
  assert.ok(arr.find(m => m.id === msg.id).reactions.length >= 2)

  // Supprimer le message efface ses réactions
  await call('DELETE', `/messages/${msg.id}`, { token: a.token })
  const after = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  const arr2 = Array.isArray(after) ? after : after.messages
  assert.deepEqual(arr2.find(m => m.id === msg.id).reactions, [])
  assert.equal((await call('POST', `/messages/${msg.id}/reactions`, { token: b.token, body: { emoji: '👍' } })).status, 400)
  assert.ok(sb)
})

test('historique paginé et rattrapage', async () => {
  const a = await register('page_a')
  const b = await register('page_b')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'pages', members: [b.userId] } })).data
  // En REST : le limiteur anti-spam du socket (20 messages / 10 s) ne s'applique pas ici
  for (let i = 1; i <= 130; i++) {
    await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: `m${i}` } })
  }

  const page = async (query = '') => (await call('GET', `/messages/${conv.id}${query}`, { token: b.token })).data
  const texts = (p) => p.messages.filter(m => m.type === 'text').map(m => m.content)

  // Dernière page : les 50 derniers, il en reste avant
  const last = await page()
  assert.equal(last.messages.length, 50)
  assert.equal(last.messages.at(-1).content, 'm130')
  assert.equal(last.has_more_before, true)
  assert.equal(last.has_more_after, false)

  // Remonter : avant le plus ancien déjà chargé
  const older = await page(`?before=${last.messages[0].id}&limit=50`)
  assert.equal(older.messages.at(-1).id, last.messages[0].id - 1)
  assert.equal(older.messages.length, 50)

  // Toute la remontée jusqu'au début : 130 messages + 1 message système, sans trou ni doublon
  let all = last.messages
  let cursor = last
  while (cursor.has_more_before) {
    cursor = await page(`?before=${all[0].id}&limit=100`)
    all = [...cursor.messages, ...all]
  }
  assert.equal(new Set(all.map(m => m.id)).size, all.length)
  assert.equal(all.filter(m => m.type === 'text').length, 130)
  assert.equal(cursor.has_more_before, false)

  // Rattrapage : tout ce qui suit un message
  const mid = all.find(m => m.content === 'm100')
  const after = await page(`?after=${mid.id}&limit=20`)
  assert.deepEqual(texts(after), Array.from({ length: 20 }, (_, i) => `m${101 + i}`))
  assert.equal(after.has_more_after, true)
  const rest = await page(`?after=${mid.id}&limit=100`)
  assert.equal(rest.messages.length, 30)
  assert.equal(rest.has_more_after, false)

  // Autour d'un message : lui au milieu, des deux côtés
  const around = await page(`?around=${mid.id}&limit=20`)
  assert.ok(around.messages.some(m => m.id === mid.id))
  assert.equal(around.has_more_before, true)
  assert.equal(around.has_more_after, true)
  assert.ok(around.messages[0].id < mid.id && around.messages.at(-1).id > mid.id)

  // Paramètres invalides, accès réservé
  assert.equal((await call('GET', `/messages/${conv.id}?before=1&after=2`, { token: b.token })).status, 400)
  assert.equal((await call('GET', `/messages/${conv.id}?before=abc`, { token: b.token })).status, 400)
  const c = await register('page_c')
  assert.equal((await call('GET', `/messages/${conv.id}?around=${mid.id}`, { token: c.token })).status, 403)
  const other = (await call('POST', '/conversations', { token: c.token, body: { name: 'ailleurs' } })).data
  assert.equal((await call('GET', `/messages/${other.id}?around=${mid.id}`, { token: c.token })).status, 404) // message d'une autre conversation
})

test('recherche : littérale, limitée aux conversations dont on est membre', async () => {
  const a = await register('find_a')
  const b = await register('find_b')
  const spy = await register('find_spy')
  const g1 = (await call('POST', '/conversations', { token: a.token, body: { name: 'projet', members: [b.userId] } })).data
  const dm = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const secret = (await call('POST', '/conversations', { token: a.token, body: { name: 'secret' } })).data
  const sa = await connect(a.token)
  for (const [cid, text] of [[g1.id, 'Rendez-vous demain à 14h'], [g1.id, 'promo 100% garantie'], [g1.id, 'un_deux'], [dm.id, 'demain on mange ?'], [secret.id, 'demain le code est 1234']]) {
    await emitAck(sa, 'send_message', { conversationId: cid, content: text })
  }

  const search = async (token, q, extra = '') => call('GET', `/search?q=${encodeURIComponent(q)}${extra}`, { token })

  const res = await search(b.token, 'demain')
  assert.equal(res.status, 200)
  assert.deepEqual(res.data.results.map(r => r.content).sort(), ['Rendez-vous demain à 14h', 'demain on mange ?'])
  // La discussion privée porte le nom de l'autre personne ; le groupe secret (où B n'est pas) n'apparaît pas
  assert.deepEqual(res.data.results.map(r => r.conversation_title).sort(), ['find_a', 'projet'])

  // Restreint à une conversation
  assert.equal((await search(b.token, 'demain', `&conversationId=${g1.id}`)).data.results.length, 1)
  assert.equal((await search(spy.token, 'demain', `&conversationId=${g1.id}`)).status, 403)
  assert.equal((await search(spy.token, 'demain')).data.results.length, 0)

  // Les jokers sont littéraux : "%" ne ramène pas tout, "_" ne vaut pas "n'importe quel caractère"
  assert.deepEqual((await search(a.token, '100%')).data.results.map(r => r.content), ['promo 100% garantie'])
  assert.deepEqual((await search(a.token, 'un_deux')).data.results.map(r => r.content), ['un_deux'])
  assert.equal((await search(a.token, 'un_d_ux')).data.results.length, 0)
  assert.equal((await search(a.token, '%%')).data.results.length, 0)

  // Trop court / trop long
  assert.equal((await search(a.token, 'a')).status, 400)
  assert.equal((await search(a.token, 'x'.repeat(101))).status, 400)

  // Messages supprimés : introuvables
  const msgs = (await call('GET', `/messages/${g1.id}`, { token: a.token })).data.messages
  await call('DELETE', `/messages/${msgs.find(m => m.content === 'un_deux').id}`, { token: a.token })
  assert.equal((await search(a.token, 'un_deux')).data.results.length, 0)
})

test('notifications push : abonnement, envoi seulement si l\'appli n\'est pas visible', async () => {
  const a = await register('push_a')
  const b = await register('push_b')
  const c = await register('push_c')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'notifs', members: [b.userId, c.userId] } })).data
  const logFile = path.join(tmpDir, 'push.log')
  const sent = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [])
  const pause = (ms) => new Promise(r => setTimeout(r, ms))

  // Clé publique, abonnement : il faut être connecté et envoyer des données valides
  assert.equal((await call('GET', '/push/key')).status, 401)
  const key = await call('GET', '/push/key', { token: b.token })
  assert.equal(key.status, 200)
  assert.ok(key.data.publicKey.length > 40)
  assert.equal((await call('GET', '/push/key', { token: a.token })).data.publicKey, key.data.publicKey)

  const sub = (n) => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: 'k1', auth: 'k2' } })
  assert.equal((await call('POST', '/push/subscribe', { token: b.token, body: { endpoint: 'http://x.com/a', keys: { p256dh: 'a', auth: 'b' } } })).status, 400)
  assert.equal((await call('POST', '/push/subscribe', { token: b.token, body: { endpoint: 'https://x.com/a' } })).status, 400)
  assert.equal((await call('POST', '/push/subscribe', { token: b.token, body: sub('b-phone') })).status, 201)
  assert.equal((await call('POST', '/push/subscribe', { token: c.token, body: sub('c-phone') })).status, 201)
  assert.equal((await call('POST', '/push/subscribe', { token: a.token, body: sub('a-phone') })).status, 201)

  assert.equal((await call('POST', '/push/test', { token: a.token })).status, 200)
  await pause(200)
  assert.deepEqual(sent().map(s => s.user_id), [a.userId])
  fs.writeFileSync(logFile, '')

  const sa = await connect(a.token)
  const send = async (content) => { await emitAck(sa, 'send_message', { conversationId: conv.id, content }); await pause(300) }

  // B et C hors ligne : ils sont notifiés, pas l'expéditeur
  await send('salut tout le monde')
  let got = sent()
  assert.deepEqual(got.map(s => s.user_id).sort(), [b.userId, c.userId].sort())
  assert.equal(got[0].payload.title, 'notifs')
  assert.equal(got[0].payload.body, 'push_a : salut tout le monde')
  assert.equal(got[0].payload.conversationId, conv.id)

  // B connecté et visible : plus de notification pour B, mais toujours pour C
  const sb = await connect(b.token)
  sb.emit('visibility', true)
  await pause(150)
  await send('deuxième')
  got = sent().slice(2)
  assert.deepEqual(got.map(s => s.user_id), [c.userId])

  // B passe en arrière-plan : il est notifié de nouveau
  sb.emit('visibility', false)
  await pause(150)
  await send('troisième')
  assert.deepEqual(sent().slice(3).map(s => s.user_id).sort(), [b.userId, c.userId].sort())

  // Désabonnement : seul le propriétaire peut retirer son abonnement
  await call('POST', '/push/unsubscribe', { token: a.token, body: { endpoint: sub('b-phone').endpoint } })
  await send('quatrième')
  assert.ok(sent().slice(5).some(s => s.user_id === b.userId))
  await call('POST', '/push/unsubscribe', { token: b.token, body: { endpoint: sub('b-phone').endpoint } })
  const before = sent().length
  await send('cinquième')
  assert.deepEqual(sent().slice(before).map(s => s.user_id), [c.userId])
})

test('photo de profil : JPEG uniquement, version, droits, temps réel', async () => {
  const a = await register('av_a')
  const b = await register('av_b')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'photos', members: [b.userId] } })).data
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7), Buffer.from([0xff, 0xd9])])
  const put = (token, body, type = 'image/jpeg') =>
    fetch(BASE + '/users/me/avatar', { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body })

  // Sans photo : 404, et pas de version
  assert.equal((await fetch(BASE + `/users/${a.userId}/avatar`, { headers: { Authorization: `Bearer ${b.token}` } })).status, 404)
  assert.equal((await call('GET', `/users/${a.userId}`, { token: b.token })).data.avatar_v, null)

  // Refus : pas connecté, mauvais type, mauvaise signature, trop lourd
  assert.equal((await put('nope', jpeg)).status, 401)
  assert.equal((await put(a.token, jpeg, 'image/png')).status, 400)
  assert.equal((await put(a.token, Buffer.from('<script>alert(1)</script>'))).status, 400)
  assert.equal((await put(a.token, Buffer.concat([jpeg, Buffer.alloc(120 * 1024)]))).status, 413)

  // Envoi : B reçoit l'événement, tout le monde voit la nouvelle version
  const sb = await connect(b.token)
  const evt = waitFor(sb, 'avatar_updated')
  const ok = await put(a.token, jpeg)
  assert.equal(ok.status, 200)
  const { avatar_v } = await ok.json()
  assert.equal(avatar_v, 1)
  assert.deepEqual(await evt, { userId: a.userId, v: 1 })

  const img = await fetch(BASE + `/users/${a.userId}/avatar?v=1`, { headers: { Authorization: `Bearer ${b.token}` } })
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), jpeg)
  assert.equal((await fetch(BASE + `/users/${a.userId}/avatar`)).status, 401)

  assert.equal((await call('GET', `/users/${a.userId}`, { token: b.token })).data.avatar_v, 1)
  const members = (await call('GET', `/conversations/${conv.id}/members`, { token: b.token })).data
  assert.equal(members.find(m => m.id === a.userId).avatar_v, 1)
  assert.equal(members.find(m => m.id === b.userId).avatar_v, null)

  // Retrait : la version change, l'image disparaît ; on ne touche qu'à SA photo (il n'existe pas de route pour celle d'un autre)
  const gone = waitFor(sb, 'avatar_updated')
  assert.equal((await call('DELETE', '/users/me/avatar', { token: a.token })).status, 200)
  assert.deepEqual(await gone, { userId: a.userId, v: null })
  assert.equal((await fetch(BASE + `/users/${a.userId}/avatar`, { headers: { Authorization: `Bearer ${b.token}` } })).status, 404)
  assert.equal((await put(a.token, jpeg).then(r => r.json())).avatar_v, 3)
})

test('connexion Google : jeton vérifié, création, liaison par email, refus', async () => {
  const AUD = 'test-client-id.apps.googleusercontent.com'
  const tok = (o = {}) => 'fake:' + JSON.stringify({ aud: AUD, sub: 'g-1', email: 'gina@gmail.com', email_verified: true, name: 'Gina Test', ...o })
  const google = (credential) => call('POST', '/auth/google', { body: { credential } })

  // Le frontend découvre l'identifiant client
  assert.equal((await call('GET', '/auth/config')).data.googleClientId, AUD)

  // Refus : jeton absent, mauvais format, mauvaise audience, expiré, email non vérifié
  assert.equal((await google(undefined)).status, 400)
  assert.equal((await google('pas-un-jeton-google-du-tout')).status, 401)
  assert.equal((await google(tok({ aud: 'autre-appli' }))).status, 401)
  assert.equal((await google(tok({ exp: 1000 }))).status, 401)
  assert.equal((await google(tok({ email_verified: false }))).status, 401)

  // Première connexion : compte créé, pseudo tiré du nom
  const first = await google(tok())
  assert.equal(first.status, 200)
  assert.equal(first.data.username, 'Gina Test')
  assert.equal((await call('GET', `/users/${first.data.userId}`, { token: first.data.token })).data.email, 'gina@gmail.com')

  // Deuxième connexion : même compte (même si l'email Google a changé, le sub fait foi)
  const again = await google(tok({ email: 'gina.new@gmail.com' }))
  assert.equal(again.data.userId, first.data.userId)

  // Pseudo déjà pris : suffixe ; compte existant avec le même email : on s'y relie
  await register('Gina Test'.replace(' ', '_')) // autre pseudo, aucun conflit
  const other = await google(tok({ sub: 'g-2', email: 'autre@gmail.com' }))
  assert.equal(other.data.username, 'Gina Test2')
  const pwd = await register('hugo')
  const linked = await google(tok({ sub: 'g-3', email: 'HUGO@test.com', name: 'Hugo G' }))
  assert.equal(linked.data.userId, pwd.userId)

  // Mode redirection : le cookie CSRF doit correspondre au champ du formulaire
  const redirect = (cookie, field, credential) => fetch(BASE + '/auth/google/redirect', {
    method: 'POST', redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...(cookie ? { Cookie: 'g_csrf_token=' + cookie } : {}) },
    body: new URLSearchParams({ credential, g_csrf_token: field }).toString()
  })
  const bad = await redirect('abc', 'xyz', tok())
  assert.equal(bad.status, 303)
  assert.match(bad.headers.get('location'), /google_error=csrf/)
  const good = await redirect('abc', 'abc', tok())
  assert.equal(good.status, 303)
  // Même forme que celle lue par le frontend (le jeton de session contient des points)
  const m = /^\/#google=(.+)\.(\d+)$/.exec(good.headers.get('location'))
  assert.equal(Number(m[2]), first.data.userId)
  assert.equal((await call('GET', '/conversations', { token: decodeURIComponent(m[1]) })).status, 200)
  assert.match((await redirect('abc', 'abc', tok({ aud: 'x' }))).headers.get('location'), /google_error=/)

  // Le jeton de session fonctionne comme un jeton normal
  assert.equal((await call('GET', '/conversations', { token: first.data.token })).status, 200)
})

test('recherche de pseudos : 3 lettres minimum, partielle, sans moi, jokers littéraux', async () => {
  const me = await register('zed_me')
  await register('bloupilou')
  await register('bloupilou1')
  await register('xblo_x')
  await register('zed_100')
  const find = (q) => call('GET', '/users/search?q=' + encodeURIComponent(q), { token: me.token })

  // Trop court : rien (on ne liste pas tout le monde)
  assert.deepEqual((await find('b')).data, [])
  assert.deepEqual((await find('bl')).data, [])
  // 3 lettres : les pseudos qui commencent par blo d'abord, puis ceux qui le contiennent
  assert.deepEqual((await find('BLO')).data.map(u => u.username), ['bloupilou', 'bloupilou1', 'xblo_x'])
  assert.deepEqual((await find('upil')).data.map(u => u.username), ['bloupilou', 'bloupilou1'])
  // Jamais moi ; les jokers SQL sont littéraux
  assert.deepEqual((await find('zed')).data.map(u => u.username), ['zed_100'])
  assert.deepEqual((await find('%%%')).data, [])
  assert.deepEqual((await find('b_o')).data, [])
  assert.deepEqual((await find('o_x')).data.map(u => u.username), ['xblo_x'])
  // Connexion obligatoire, et jamais d'email dans la réponse
  assert.equal((await call('GET', '/users/search?q=blo')).status, 401)
  assert.equal(Object.keys((await find('blo')).data[0]).sort().join(), 'avatar_v,id,username')
})

test('profil : pseudo, mot de passe, sessions révoquées', async () => {
  const a = await register('prof_a')
  const b = await register('prof_b')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'profils', members: [b.userId] } })).data
  const sb = await connect(b.token)

  // Pseudo : validé, unique (sans tenir compte de la casse), diffusé aux membres de mes conversations
  assert.equal((await call('PUT', `/users/${b.userId}`, { token: a.token, body: { username: 'hack' } })).status, 403)
  assert.equal((await call('PUT', `/users/${a.userId}`, { token: a.token, body: { username: 'x' } })).status, 400)
  assert.equal((await call('PUT', `/users/${a.userId}`, { token: a.token, body: { username: 'PROF_B' } })).status, 409)
  const evt = waitFor(sb, 'profile_updated')
  assert.equal((await call('PUT', `/users/${a.userId}`, { token: a.token, body: { username: 'Prof_Alice' } })).status, 200)
  assert.deepEqual(await evt, { userId: a.userId, username: 'Prof_Alice' })
  assert.equal((await call('GET', `/users/${a.userId}`, { token: b.token })).data.username, 'Prof_Alice')
  // Un message envoyé après le changement porte le nouveau pseudo (le jeton, lui, garde l'ancien : la base fait foi)
  const msg = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'salut' } })
  assert.equal(msg.data.username, 'Prof_Alice')
  // Je peux changer la casse de MON pseudo
  assert.equal((await call('PUT', `/users/${a.userId}`, { token: a.token, body: { username: 'prof_alice' } })).status, 200)

  // Mot de passe : actuel obligatoire, nouveau valide
  const pw = (token, body) => call('POST', '/users/me/password', { token, body })
  assert.equal((await pw(a.token, { currentPassword: 'faux-mdp', newPassword: 'nouveau123' })).status, 400)
  assert.equal((await pw(a.token, { newPassword: 'nouveau123' })).status, 400)
  assert.equal((await pw(a.token, { currentPassword: 'secret123', newPassword: '123' })).status, 400)
  assert.equal((await pw('nope', { currentPassword: 'secret123', newPassword: 'nouveau123' })).status, 401)

  // Deux appareils connectés ; je change le mot de passe depuis le premier
  const phone = await connect(a.token)
  const laptop = await connect(a.token)
  const gone = new Promise((resolve) => laptop.once('disconnect', resolve))
  const changed = await pw(a.token, { currentPassword: 'secret123', newPassword: 'nouveau123' })
  assert.equal(changed.status, 200)
  await gone // l'autre appareil est coupé
  assert.equal(laptop.connected, false)

  // L'ancien jeton ne sert plus (API et socket), le nouveau fonctionne
  assert.equal((await call('GET', '/conversations', { token: a.token })).status, 401)
  assert.equal((await call('GET', '/conversations', { token: changed.data.token })).status, 200)
  await assert.rejects(connect(a.token), /Token invalide/)
  const fresh = await connect(changed.data.token)
  assert.equal(fresh.connected, true)
  assert.ok(phone) // (la socket du téléphone appelant est remplacée côté client par la nouvelle)

  // Compte créé via Google : choisit un mot de passe sans l'ancien (le jeton de session le prouve)
  const g = await call('POST', '/auth/google', { body: { credential: 'fake:' + JSON.stringify({ aud: 'test-client-id.apps.googleusercontent.com', sub: 'g-prof', email: 'prof.g@gmail.com', email_verified: true, name: 'Prof Gee' }) } })
  assert.equal(g.status, 200)
  const me = (await call('GET', `/users/${g.data.userId}`, { token: g.data.token })).data
  assert.equal(me.password_set, 0)
  assert.equal(me.google_linked, 1)
  const chosen = await pw(g.data.token, { newPassword: 'choisi-123' })
  assert.equal(chosen.status, 200)
  assert.equal((await call('GET', `/users/${g.data.userId}`, { token: chosen.data.token })).data.password_set, 1)
  // À partir de là, l'ancien mot de passe est exigé comme pour tout le monde
  assert.equal((await pw(chosen.data.token, { newPassword: 'encore-123' })).status, 400)
})

test('administration : mot de passe oublié (script serveur) et déconnexion des appareils', async () => {
  const bcrypt = require('bcryptjs')
  const sqlite3 = require('sqlite3')
  const { spawnSync } = require('node:child_process')
  const admin = (...args) => spawnSync(process.execPath, ['scripts/admin.js', ...args], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8',
    env: { ...process.env, DB_PATH: path.join(tmpDir, 'test.db'), JWT_SECRET: 'test-secret', DOTENV_CONFIG_QUIET: 'true' }
  })
  const hashOf = (id) => new Promise((resolve, reject) => {
    const d = new sqlite3.Database(path.join(tmpDir, 'test.db'))
    d.get('SELECT password FROM users WHERE id = ?', [id], (err, row) => { d.close(); err ? reject(err) : resolve(row.password) })
  })

  const u = await register('oublie')
  const socket = await connect(u.token)
  const closed = new Promise((resolve) => socket.once('disconnect', resolve))

  // Erreurs : compte inconnu, mot de passe trop court, commande inconnue, aide
  assert.equal(admin('reset-password', 'personne').status, 1)
  assert.match(admin('reset-password', 'personne').stderr, /introuvable/)
  assert.equal(admin('reset-password', 'oublie', '--password', '123').status, 1)
  assert.equal(admin('bogus').status, 1)
  assert.equal(admin('help').status, 0)
  assert.match(admin('list').stdout, /oublie/)

  // Mot de passe temporaire : affiché une fois, lisible (sans caractères ambigus), réellement enregistré
  const res = admin('reset-password', 'OUBLIE@test.com')
  assert.equal(res.status, 0, res.stderr)
  const temp = /Mot de passe temporaire : (\S+)/.exec(res.stdout)?.[1]
  assert.match(temp, /^[a-zA-Z2-9]{12}$/)
  assert.doesNotMatch(temp, /[01OlI]/)
  assert.equal(await bcrypt.compare(temp, await hashOf(u.userId)), true)
  assert.equal(await bcrypt.compare('secret123', await hashOf(u.userId)), false)

  // L'ancienne session est révoquée aussitôt côté API, et la connexion ouverte est coupée par le serveur
  assert.equal((await call('GET', '/conversations', { token: u.token })).status, 401)
  await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error('socket non coupée')), 3000))])

  // Mot de passe choisi
  assert.equal(admin('reset-password', String(u.userId), '--password', 'choisi-par-admin').status, 0)
  assert.equal(await bcrypt.compare('choisi-par-admin', await hashOf(u.userId)), true)
})

test('envoi fiable : un message renvoyé (même clientId) n\'est enregistré et diffusé qu\'une fois', async () => {
  const a = await register('fiab_a')
  const b = await register('fiab_b')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'fiable', members: [b.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const got = []
  sb.on('new_message', (m) => got.push(m))
  const pause = (ms) => new Promise(r => setTimeout(r, ms))

  const first = await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'une fois', clientId: 'abc-12345-xyz' })
  assert.equal(first.ok, true)
  assert.equal(first.message.client_id, 'abc-12345-xyz')
  // Même message renvoyé (ex : l'ack s'est perdu) : même message, pas de 2e diffusion
  const again = await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'une fois', clientId: 'abc-12345-xyz' })
  assert.equal(again.ok, true)
  assert.equal(again.message.id, first.message.id)
  // Renvois simultanés : un seul gagne
  const [r1, r2, r3] = await Promise.all([1, 2, 3].map(() => emitAck(sa, 'send_message', { conversationId: conv.id, content: 'course', clientId: 'race-000-1111' })))
  assert.equal(new Set([r1.message.id, r2.message.id, r3.message.id]).size, 1)
  // Par HTTP : 201 la 1re fois, 200 ensuite
  const h1 = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'http', clientId: 'http-0000-aaaa' } })
  const h2 = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'http', clientId: 'http-0000-aaaa' } })
  assert.deepEqual([h1.status, h2.status, h1.data.id === h2.data.id], [201, 200, true])
  // Le clientId est propre à chaque auteur ; un clientId invalide est simplement ignoré
  const other = await call('POST', '/messages', { token: b.token, body: { conversationId: conv.id, content: 'autre', clientId: 'http-0000-aaaa' } })
  assert.equal(other.status, 201)
  const bad1 = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'x', clientId: '<script>' } })
  const bad2 = await call('POST', '/messages', { token: a.token, body: { conversationId: conv.id, content: 'y', clientId: '<script>' } })
  assert.deepEqual([bad1.status, bad2.status, bad1.data.id !== bad2.data.id], [201, 201, true])

  await pause(300)
  assert.equal(got.filter(m => m.content === 'une fois').length, 1)
  assert.equal(got.filter(m => m.content === 'course').length, 1)
  assert.equal(got.filter(m => m.content === 'http').length, 1)
  const history = (await call('GET', `/messages/${conv.id}?limit=100`, { token: b.token })).data.messages
  assert.equal(history.filter(m => m.content === 'une fois').length, 1)
})

test('sourdine : par personne et par discussion, plus de notification push', async () => {
  const a = await register('mute_a')
  const b = await register('mute_b')
  const c = await register('mute_c')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'sourdine', members: [b.userId, c.userId] } })).data
  const logFile = path.join(tmpDir, 'push.log')
  const pushedTo = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [])
  const pause = (ms) => new Promise(r => setTimeout(r, ms))
  for (const [u, n] of [[b, 'b'], [c, 'c']]) {
    await call('POST', '/push/subscribe', { token: u.token, body: { endpoint: `https://push.example.com/mute-${n}`, keys: { p256dh: 'k1', auth: 'k2' } } })
  }
  const mute = (token, id, muted) => call('PUT', `/conversations/${id}/mute`, { token, body: { muted } })
  const listed = async (token) => (await call('GET', '/conversations', { token })).data.find(x => x.id === conv.id)

  // Validation et droits
  assert.equal((await mute(b.token, conv.id, 'oui')).status, 400)
  assert.equal((await mute(b.token, 999999, true)).status, 404)
  const outsider = await register('mute_out')
  assert.equal((await mute(outsider.token, conv.id, true)).status, 404)
  assert.equal((await listed(b.token)).muted, false)

  // B coupe : son autre appareil est prévenu, la liste le reflète, mais pas celle des autres
  const sb = await connect(b.token)
  const evt = waitFor(sb, 'conversation_muted')
  assert.equal((await mute(b.token, conv.id, true)).status, 200)
  assert.deepEqual(await evt, { conversationId: conv.id, muted: true })
  assert.equal((await listed(b.token)).muted, true)
  assert.equal((await listed(c.token)).muted, false)

  // A écrit : C est notifié, B (en sourdine) ne l'est pas
  fs.writeFileSync(logFile, '')
  const sa = await connect(a.token)
  await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'coucou' })
  await pause(300)
  assert.deepEqual(pushedTo().map(p => p.user_id), [c.userId])

  // B réactive : il est de nouveau notifié
  assert.equal((await mute(b.token, conv.id, false)).status, 200)
  fs.writeFileSync(logFile, '')
  await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'encore' })
  await pause(300)
  assert.deepEqual(pushedTo().map(p => p.user_id).sort(), [b.userId, c.userId].sort())
})

test('photo de groupe : admins seulement, JPEG validé, visible des membres uniquement', async () => {
  const a = await register('gav_a')
  const b = await register('gav_b')
  const out = await register('gav_out')
  const group = (await call('POST', '/conversations', { token: a.token, body: { name: 'photos de groupe', members: [b.userId] } })).data
  const dm = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 9), Buffer.from([0xff, 0xd9])])
  const put = (token, id, body, type = 'image/jpeg') =>
    fetch(BASE + `/conversations/${id}/avatar`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body })
  const getImg = (token, id) => fetch(BASE + `/conversations/${id}/avatar`, { headers: { Authorization: `Bearer ${token}` } })
  const listed = async (token) => (await call('GET', '/conversations', { token })).data.find(x => x.id === group.id)

  assert.equal((await listed(b.token)).avatar_v, null)
  assert.equal((await getImg(b.token, group.id)).status, 404)

  // Refus : membre simple, étranger, discussion privée, mauvais type / signature / taille
  assert.equal((await put(b.token, group.id, jpeg)).status, 403)
  assert.equal((await put(out.token, group.id, jpeg)).status, 404)
  assert.equal((await put(a.token, dm.id, jpeg)).status, 400)
  assert.equal((await put(a.token, group.id, jpeg, 'image/png')).status, 400)
  assert.equal((await put(a.token, group.id, Buffer.from('<script>alert(1)</script>'))).status, 400)
  assert.equal((await put(a.token, group.id, Buffer.concat([jpeg, Buffer.alloc(120 * 1024)]))).status, 413)

  // L'admin change la photo : message système + rafraîchissement chez les membres
  const sb = await connect(b.token)
  const updated = waitFor(sb, 'conversation_updated')
  const ok = await put(a.token, group.id, jpeg)
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).avatar_v, 1)
  await updated
  assert.equal((await listed(b.token)).avatar_v, 1)
  const history = (await call('GET', `/messages/${group.id}`, { token: b.token })).data.messages
  assert.ok(history.some(m => m.type === 'system' && /a changé la photo du groupe/.test(m.content)))

  // L'image : membres seulement
  const img = await getImg(b.token, group.id)
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), jpeg)
  assert.equal((await getImg(out.token, group.id)).status, 404)
  assert.equal((await fetch(BASE + `/conversations/${group.id}/avatar`)).status, 401)

  // Retrait : admin seulement
  assert.equal((await call('DELETE', `/conversations/${group.id}/avatar`, { token: b.token })).status, 403)
  assert.equal((await call('DELETE', `/conversations/${group.id}/avatar`, { token: a.token })).status, 200)
  assert.equal((await listed(b.token)).avatar_v, null)
  assert.equal((await getImg(b.token, group.id)).status, 404)
})

test('photos : envoi, accès réservé aux membres, quota (les plus anciennes disparaissent), suppression', async () => {
  const a = await register('att_a')
  const b = await register('att_b')
  const out = await register('att_out')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { name: 'photos', members: [b.userId] } })).data
  const jpeg = (kb) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(Math.round(kb * 1024), 7), Buffer.from([0xff, 0xd9])])
  const upload = (token, convId, body, type = 'image/jpeg') =>
    fetch(BASE + `/attachments?conversationId=${convId}&w=800&h=600`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body })
  const getImg = (token, id) => fetch(BASE + `/attachments/${id}`, token ? { headers: { Authorization: `Bearer ${token}` } } : {})
  const sa = await connect(a.token)
  const sb = await connect(b.token)

  // Refus
  assert.equal((await upload(out.token, conv.id, jpeg(1))).status, 404)
  assert.equal((await upload(a.token, conv.id, jpeg(1), 'image/png')).status, 400)
  assert.equal((await upload(a.token, conv.id, Buffer.from('<script>alert(1)</script>'))).status, 400)
  assert.equal((await upload(a.token, conv.id, jpeg(700))).status, 413)

  // Envoi + message avec photo seule (sans texte)
  const up = await upload(a.token, conv.id, jpeg(1))
  assert.equal(up.status, 201)
  const photo = await up.json()
  assert.deepEqual([photo.width, photo.height, photo.available], [800, 600, 1])
  const incoming = waitFor(sb, 'new_message')
  const sent = await emitAck(sa, 'send_message', { conversationId: conv.id, content: '', attachmentId: photo.id, clientId: 'photo-client-0001' })
  assert.equal(sent.ok, true)
  assert.deepEqual(sent.message.attachment, { id: photo.id, width: 800, height: 600, available: true })
  assert.equal((await incoming).attachment.id, photo.id)
  const listed = (await call('GET', '/conversations', { token: b.token })).data.find(x => x.id === conv.id)
  assert.equal(listed.last_message.has_attachment, true)

  // Renvoi du même clientId : pas de doublon, la photo n'est pas « consommée » deux fois
  const again = await emitAck(sa, 'send_message', { conversationId: conv.id, content: '', attachmentId: photo.id, clientId: 'photo-client-0001' })
  assert.equal(again.ok, true)
  assert.equal(again.message.id, sent.message.id)

  // Mauvais usages : photo d'un autre, déjà utilisée, message vide sans photo
  const p2 = await (await upload(b.token, conv.id, jpeg(1))).json()
  assert.equal((await emitAck(sa, 'send_message', { conversationId: conv.id, content: '', attachmentId: p2.id })).ok, false)
  assert.equal((await emitAck(sb, 'send_message', { conversationId: conv.id, content: '', attachmentId: photo.id })).ok, false)
  assert.equal((await emitAck(sa, 'send_message', { conversationId: conv.id, content: '  ' })).ok, false)
  assert.equal((await emitAck(sa, 'send_message', { conversationId: conv.id, content: '', attachmentId: 999999 })).ok, false)

  // Lecture : membres seulement, connecté seulement
  const img = await getImg(b.token, photo.id)
  assert.equal(img.status, 200)
  assert.equal(img.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), jpeg(1))
  assert.equal((await getImg(out.token, photo.id)).status, 404)
  assert.equal((await getImg(null, photo.id)).status, 401)

  // Quota (1 Mo en test) : trois photos de 400 Ko → la plus ancienne devient indisponible
  const ids = []
  for (let i = 0; i < 3; i++) {
    const p = await (await upload(a.token, conv.id, jpeg(400))).json()
    const r = await emitAck(sa, 'send_message', { conversationId: conv.id, content: `grosse ${i}`, attachmentId: p.id })
    assert.equal(r.ok, true)
    ids.push({ photo: p.id, message: r.message.id })
  }
  assert.equal((await getImg(b.token, photo.id)).status, 410) // les toutes premières (petites) d'abord
  assert.equal((await getImg(b.token, ids[0].photo)).status, 410)
  assert.equal((await getImg(b.token, ids[1].photo)).status, 200)
  assert.equal((await getImg(b.token, ids[2].photo)).status, 200)
  const history = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data.messages
  assert.equal(history.find(m => m.id === sent.message.id).attachment.available, false)
  assert.equal(history.find(m => m.id === ids[2].message).attachment.available, true)

  // Supprimer le message supprime la photo
  const del = await call('DELETE', `/messages/${ids[2].message}`, { token: a.token })
  assert.equal(del.status, 200)
  assert.equal((await getImg(a.token, ids[2].photo)).status, 410)
})

test('emails : confirmation à l\'inscription, mot de passe oublié par lien, liaison Google d\'un compte non confirmé', async () => {
  const mailLog = path.join(tmpDir, 'mail.log')
  const mails = (to) => (fs.existsSync(mailLog) ? fs.readFileSync(mailLog, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []).filter(m => m.to === to)
  const pause = (ms) => new Promise(r => setTimeout(r, ms))
  const tokenOf = (mail, kind) => new RegExp(`/\\?${kind}=([A-Za-z0-9_-]+)`).exec(mail.text)[1]
  const me = async (u) => (await call('GET', `/users/${u.userId}`, { token: u.token })).data

  assert.equal((await call('GET', '/auth/config')).data.emailEnabled, true)

  // Inscription : mail de confirmation, compte non confirmé
  const a = await register('mail_a')
  await pause(300)
  assert.equal(mails('mail_a@test.com').length, 1)
  assert.match(mails('mail_a@test.com')[0].subject, /Confirme/)
  assert.equal((await me(a)).email_verified, 0)
  assert.equal((await call('POST', '/auth/resend-verification', { token: a.token })).status, 429) // le mail vient de partir

  // Confirmation : lien valable une seule fois, mauvais jeton refusé
  assert.equal((await call('POST', '/auth/verify', { body: { token: 'n-importe-quoi-de-trop-court' } })).status, 400)
  const verifyToken = tokenOf(mails('mail_a@test.com')[0], 'verify')
  assert.equal((await call('POST', '/auth/verify', { body: { token: verifyToken } })).status, 200)
  assert.equal((await me(a)).email_verified, 1)
  assert.equal((await call('POST', '/auth/verify', { body: { token: verifyToken } })).status, 400)
  assert.equal((await call('POST', '/auth/resend-verification', { token: a.token })).data.already, true)

  // Mot de passe oublié : même réponse pour une adresse inconnue, aucun mail envoyé
  const unknown = await call('POST', '/auth/forgot', { body: { email: 'personne@test.com' } })
  assert.deepEqual([unknown.status, unknown.data], [200, { ok: true }])
  assert.equal((await call('POST', '/auth/forgot', { body: {} })).status, 400)
  await pause(200)
  assert.equal(mails('personne@test.com').length, 0)

  const known = await call('POST', '/auth/forgot', { body: { email: 'MAIL_A@test.com' } })
  assert.deepEqual([known.status, known.data], [200, { ok: true }])
  await pause(300)
  assert.equal(mails('mail_a@test.com').filter(m => /Mot de passe/.test(m.subject)).length, 1)
  await call('POST', '/auth/forgot', { body: { email: 'mail_a@test.com' } }) // 2ᵉ demande dans la minute : pas de 2ᵉ mail
  await pause(300)
  const resets = mails('mail_a@test.com').filter(m => /Mot de passe/.test(m.subject))
  assert.equal(resets.length, 1)
  assert.match(resets[0].html, /koroba\.test\/\?reset=/)

  // Nouveau mot de passe : mot de passe trop court refusé sans brûler le lien, puis succès
  const resetToken = tokenOf(resets[0], 'reset')
  assert.equal((await call('POST', '/auth/reset', { body: { token: resetToken, password: '123' } })).status, 400)
  assert.equal((await call('POST', '/auth/reset', { body: { token: 'zzzzzzzzzzzzzzzzzzzzzzzzzz', password: 'nouveau-mdp-1' } })).status, 400)
  assert.equal((await call('POST', '/auth/reset', { body: { token: resetToken, password: 'nouveau-mdp-1' } })).status, 200)
  assert.equal((await call('POST', '/auth/reset', { body: { token: resetToken, password: 'autre-mdp-2' } })).status, 400) // une seule fois
  assert.equal((await call('GET', '/conversations', { token: a.token })).status, 401) // ancienne session coupée
  // (pas de connexion ici : le test des échecs de connexion bloque l'IP des tests) → on vérifie l'empreinte dans la base
  const stored = await new Promise((resolve, reject) => {
    const sqlite3 = require('sqlite3')
    const conn = new sqlite3.Database(path.join(tmpDir, 'test.db'), sqlite3.OPEN_READONLY)
    conn.get('SELECT password FROM users WHERE id = ?', [a.userId], (err, row) => { conn.close(); err ? reject(err) : resolve(row.password) })
  })
  const bcrypt = require('bcryptjs')
  assert.equal(await bcrypt.compare('nouveau-mdp-1', stored), true)
  assert.equal(await bcrypt.compare('secret123', stored), false)

  // Compte jamais confirmé + Google avec la même adresse : le mot de passe d'origine est neutralisé
  const squatter = await call('POST', '/auth/register', { body: { username: 'mail_g', email: 'mail.g@gmail.com', password: 'mdp-du-squatteur' } })
  const gtok = 'fake:' + JSON.stringify({ aud: 'test-client-id.apps.googleusercontent.com', sub: 'g-mail-1', email: 'mail.g@gmail.com', email_verified: true, name: 'Mail G' })
  const g = await call('POST', '/auth/google', { body: { credential: gtok } })
  assert.equal(g.status, 200)
  assert.equal(g.data.userId, squatter.data.userId) // même compte
  assert.equal((await call('GET', '/conversations', { token: squatter.data.token })).status, 401) // session du squatteur coupée
  const mine = (await call('GET', `/users/${g.data.userId}`, { token: g.data.token })).data
  assert.deepEqual([mine.email_verified, mine.password_set, mine.google_linked], [1, 0, 1])
})

test('pseudo : 15 caractères maximum (inscription et changement de pseudo)', async () => {
  const reg = (username, n) => call('POST', '/auth/register', { body: { username, email: `pseudo${n}@test.com`, password: 'secret123' } })
  assert.equal((await reg('x'.repeat(16), 1)).status, 400)
  const ok = await reg('y'.repeat(15), 2)
  assert.equal(ok.status, 201)
  const rename = (name) => call('PUT', `/users/${ok.data.userId}`, { token: ok.data.token, body: { username: name } })
  assert.equal((await rename('z'.repeat(16))).status, 400)
  assert.equal((await rename('z'.repeat(15))).status, 200)
})

test('suppression de compte : données effacées, groupes et discussions privées cohérents, pseudo libéré', async () => {
  const a = await register('del_a')
  const b = await register('del_b')
  const c = await register('del_c')
  const group = (await call('POST', '/conversations', { token: b.token, body: { name: 'groupe de del_b', members: [a.userId, c.userId] } })).data
  const solo = (await call('POST', '/conversations', { token: b.token, body: { name: 'seul', members: [] } })).data
  const dm = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 5), Buffer.from([0xff, 0xd9])])
  const photo = await (await fetch(BASE + `/attachments?conversationId=${group.id}`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}`, 'Content-Type': 'image/jpeg' }, body: jpeg })).json()
  const photoMsg = await emitAck(sb, 'send_message', { conversationId: group.id, content: 'ma photo', attachmentId: photo.id })
  await emitAck(sb, 'send_message', { conversationId: dm.id, content: 'secret de del_b' })
  const aMsg = await emitAck(sa, 'send_message', { conversationId: dm.id, content: 'message de del_a' })
  assert.equal((await call('POST', `/messages/${aMsg.message.id}/reactions`, { token: b.token, body: { emoji: '👍' } })).status, 200)
  const del = (token, body) => call('POST', '/users/me/delete', { token, body })
  const photoStatus = async () => (await fetch(BASE + `/attachments/${photo.id}`, { headers: { Authorization: `Bearer ${a.token}` } })).status

  // Confirmation obligatoire
  assert.equal((await del(b.token, {})).status, 403)
  assert.equal((await del(b.token, { password: 'mauvais' })).status, 403)
  assert.equal(await photoStatus(), 200)

  // Suppression
  const prof = waitFor(sa, 'profile_updated')
  assert.equal((await del(b.token, { password: 'secret123' })).status, 200)
  assert.deepEqual(await prof, { userId: b.userId, username: `Ancien membre #${b.userId}` })
  assert.equal((await call('GET', '/conversations', { token: b.token })).status, 401) // plus de session

  // Ses photos et ses messages disparaissent ; ceux des autres restent
  assert.equal(await photoStatus(), 410)
  const groupHistory = (await call('GET', `/messages/${group.id}`, { token: a.token })).data.messages
  assert.equal(groupHistory.find(m => m.id === photoMsg.message.id).is_deleted, true)
  assert.equal(groupHistory.find(m => m.id === photoMsg.message.id).attachment, null)
  assert.ok(groupHistory.some(m => m.type === 'system' && m.content === `Ancien membre #${b.userId} a quitté le groupe`))
  const dmHistory = (await call('GET', `/messages/${dm.id}`, { token: a.token })).data.messages
  assert.equal(dmHistory.find(m => m.content === 'message de del_a').is_deleted, false)
  assert.equal(dmHistory.filter(m => m.content === 'secret de del_b').length, 0)
  assert.deepEqual(dmHistory.find(m => m.id === aMsg.message.id).reactions, []) // sa réaction a disparu

  // Le groupe : del_b n'en fait plus partie, un autre membre est devenu admin ; son groupe « seul » a disparu
  const list = (await call('GET', '/conversations', { token: a.token })).data
  const g = list.find(x => x.id === group.id)
  assert.equal(g.member_ids.includes(b.userId), false)
  assert.equal((await call('GET', `/conversations/${group.id}/members`, { token: a.token })).data.filter(m => m.is_admin).length, 1)
  assert.equal((await call("GET", `/messages/${solo.id}`, { token: a.token })).status, 403)

  // La discussion privée reste, avec un nom d'ancien membre ; il n'est ni cherchable ni ajoutable
  assert.equal(list.find(x => x.id === dm.id).other_user.username, `Ancien membre #${b.userId}`)
  assert.deepEqual((await call('GET', '/users/search?q=del_b', { token: a.token })).data, [])
  assert.equal((await call('GET', '/users?search=del_b', { token: a.token })).data, null)
  assert.equal((await call('GET', '/users/contacts', { token: a.token })).data.some(u => u.id === b.userId), false)
  assert.notEqual((await call('POST', '/conversations', { token: a.token, body: { name: 'fantômes', members: [b.userId] } })).status, 201)

  // Pseudo et email libérés ; le pseudo réservé aux anciens membres est refusé
  assert.equal((await call('POST', '/auth/register', { body: { username: 'del_b', email: 'del_b@test.com', password: 'secret123' } })).status, 201)
  assert.equal((await call('POST', '/auth/register', { body: { username: 'Ancien membre 9', email: 'am9@test.com', password: 'secret123' } })).status, 400)

  // Compte Google sans mot de passe : on confirme en tapant son pseudo
  const gtok = 'fake:' + JSON.stringify({ aud: 'test-client-id.apps.googleusercontent.com', sub: 'g-del-1', email: 'del.g@gmail.com', email_verified: true, name: 'DelGee' })
  const g1 = await call('POST', '/auth/google', { body: { credential: gtok } })
  assert.equal(g1.status, 200)
  assert.equal((await del(g1.data.token, { confirm: 'quelqun' })).status, 403)
  assert.equal((await del(g1.data.token, { confirm: 'delgee' })).status, 200)
  const g2 = await call('POST', '/auth/google', { body: { credential: gtok } }) // se reconnecter crée un compte tout neuf
  assert.equal(g2.status, 200)
  assert.notEqual(g2.data.userId, g1.data.userId)
})

test('blocage et signalement : messages privés coupés, notifications coupées, signalement conservé', async () => {
  const a = await register('mod_a')
  const b = await register('mod_b')
  const c = await register('mod_c')
  const dm = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const group = (await call('POST', '/conversations', { token: a.token, body: { name: 'modération', members: [b.userId, c.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const block = (token, id) => call('PUT', `/blocks/${id}`, { token })
  const unblock = (token, id) => call('DELETE', `/blocks/${id}`, { token })

  // Validation
  assert.equal((await block(a.token, a.userId)).status, 400)
  assert.equal((await block(a.token, 999999)).status, 404)
  assert.deepEqual((await call('GET', '/blocks', { token: a.token })).data, [])

  // A bloque B : A est prévenu sur ses autres appareils, la liste est à jour
  const evt = waitFor(sa, 'blocks_updated')
  assert.equal((await block(a.token, b.userId)).status, 200)
  assert.equal((await block(a.token, b.userId)).status, 200) // sans effet la 2ᵉ fois
  assert.deepEqual((await evt).map(u => u.id), [b.userId])
  assert.deepEqual((await call('GET', '/blocks', { token: a.token })).data.map(u => u.username), ['mod_b'])

  // Messages privés refusés dans les DEUX sens ; les groupes restent ouverts
  assert.equal((await emitAck(sb, 'send_message', { conversationId: dm.id, content: 'hé' })).ok, false)
  assert.equal((await emitAck(sa, 'send_message', { conversationId: dm.id, content: 'hé' })).ok, false)
  assert.equal((await emitAck(sb, 'send_message', { conversationId: group.id, content: 'dans le groupe' })).ok, true)

  // Notifications : A (qui a bloqué B) n'est pas notifié des messages de B, C l'est
  const logFile = path.join(tmpDir, 'push.log')
  const pushedTo = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse).map(p => p.user_id) : [])
  for (const [u, n] of [[a, 'a'], [c, 'c']]) {
    await call('POST', '/push/subscribe', { token: u.token, body: { endpoint: `https://push.example.com/mod-${n}`, keys: { p256dh: 'k1', auth: 'k2' } } })
  }
  fs.writeFileSync(logFile, '')
  const spoken = await emitAck(sb, 'send_message', { conversationId: group.id, content: 'message de b' })
  await new Promise(r => setTimeout(r, 300))
  assert.deepEqual(pushedTo(), [c.userId])

  // Débloquer rouvre la discussion privée
  assert.equal((await unblock(a.token, b.userId)).status, 200)
  assert.equal((await emitAck(sb, 'send_message', { conversationId: dm.id, content: 'on se reparle' })).ok, true)

  // Signalement : motif obligatoire, pas son propre message, pas un message hors de mes discussions, copie conservée, une seule fois
  const report = (token, body) => call('POST', '/reports', { token, body })
  assert.equal((await report(c.token, { messageId: spoken.message.id })).status, 400)
  assert.equal((await report(c.token, { messageId: spoken.message.id, reason: 'nimporte' })).status, 400)
  assert.equal((await report(b.token, { messageId: spoken.message.id, reason: 'spam' })).status, 400)
  const outsider = await register('mod_out')
  assert.equal((await report(outsider.token, { messageId: spoken.message.id, reason: 'spam' })).status, 404)
  assert.equal((await report(c.token, { messageId: spoken.message.id, reason: 'harcelement', details: 'insultes' })).status, 201)
  assert.equal((await report(c.token, { messageId: spoken.message.id, reason: 'harcelement' })).status, 201) // idempotent

  const sqlite3 = require('sqlite3')
  const rows = await new Promise((resolve, reject) => {
    const conn = new sqlite3.Database(path.join(tmpDir, 'test.db'), sqlite3.OPEN_READONLY)
    conn.all('SELECT * FROM reports', (err, r) => { conn.close(); err ? reject(err) : resolve(r) })
  })
  const mine = rows.filter(r => r.message_id === spoken.message.id)
  assert.equal(mine.length, 1)
  assert.deepEqual([mine[0].reporter_id, mine[0].reported_user_id, mine[0].message_content, mine[0].reason, mine[0].details], [c.userId, b.userId, 'message de b', 'harcelement', 'insultes'])
})

test('pages publiques : confidentialité et support, lisibles sans compte', async () => {
  for (const [path_, title] of [['/legal/confidentialite', 'Politique de confidentialité'], ['/legal/support', 'Aide et support']]) {
    const res = await fetch(BASE + path_)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /text\/html/)
    const html = await res.text()
    assert.ok(html.includes(title))
    assert.ok(html.includes('contact@koroba.test')) // SUPPORT_EMAIL
  }
})

test("messages : la version de l'avatar de l'auteur accompagne chaque message", async () => {
  const a = await register('av_msg')
  const b = await register('av_msg2')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const sa = await connect(a.token)
  const { message } = await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'coucou' })
  assert.equal(message.sender_avatar_v, null) // pas de photo de profil
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1), Buffer.from([0xff, 0xd9])])
  const put = await fetch(BASE + '/users/me/avatar', { method: 'PUT', headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'image/jpeg' }, body: jpeg })
  assert.equal(put.status, 200)
  const { avatar_v } = await put.json()
  const page = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data
  assert.equal(page.messages.at(-1).sender_avatar_v, avatar_v)
})

test('GIFs : envoi, adresses Giphy uniquement, aperçus, signalement, suppression', async () => {
  const a = await register('gif_a')
  const b = await register('gif_b')
  assert.equal((await call('GET', '/gifs/config')).status, 401)
  assert.deepEqual((await call('GET', '/gifs/config', { token: a.token })).data, { apiKey: 'test-giphy' })
  const dm = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const gif = { id: 'abc123', url: 'https://media1.giphy.com/media/v1.Y2lk/abc123/200.webp?cid=xyz&rid=200.webp', width: 356, height: 200 }
  const send = (body) => emitAck(sa, 'send_message', { conversationId: dm.id, content: '', ...body })

  // Refusés : autre site, http, faux domaine, tailles absurdes, GIF accompagné d'un texte
  for (const bad of [
    'oups', {}, { ...gif, url: 'https://evil.example/x.webp' }, { ...gif, url: 'http://media1.giphy.com/x.webp' },
    { ...gif, url: 'https://media1.giphy.com.evil.example/x.webp' }, { ...gif, url: 'https://media1.giphy.com@evil.example/x.webp' },
    { ...gif, url: 'javascript:alert(1)' }, { ...gif, width: 0 }, { ...gif, height: '200' }, { ...gif, id: '../x' }, { ...gif, mp4: 'https://evil.example/x.mp4' }
  ]) assert.equal((await send({ gif: bad })).error, 'GIF invalide', JSON.stringify(bad))
  assert.equal((await send({ gif, content: 'coucou' })).ok, false)
  assert.equal((await send({})).ok, false) // sans GIF, un message vide reste refusé

  // Envoi : reçu en direct, présent dans l'historique et dans l'aperçu ; les champs en trop sont ignorés
  const got = waitFor(sb, 'new_message')
  const sent = await send({ gif: { ...gif, extra: 'x' } })
  assert.equal(sent.ok, true)
  assert.deepEqual((await got).gif, gif)
  const history = async () => (await call('GET', `/messages/${dm.id}`, { token: b.token })).data.messages
  assert.deepEqual((await history()).at(-1).gif, gif)
  const last = async () => (await call('GET', '/conversations', { token: b.token })).data.find(c => c.id === dm.id).last_message
  assert.equal((await last()).has_gif, true)

  // Avec sa version vidéo
  const video = { ...gif, mp4: 'https://media1.giphy.com/media/v1.Y2lk/abc123/200.mp4?cid=xyz' }
  assert.deepEqual((await send({ gif: video })).message.gif, video)

  // Répondre à un GIF ; un GIF ne se modifie pas
  const answer = await emitAck(sb, 'send_message', { conversationId: dm.id, content: 'mdr', replyTo: sent.message.id })
  assert.equal(answer.message.reply_to.has_gif, true)
  assert.equal((await call('PATCH', `/messages/${sent.message.id}`, { token: a.token, body: { content: 'texte' } })).status, 400)

  // Signalement : l'adresse du GIF est conservée, même après la suppression du message
  assert.equal((await call('POST', '/reports', { token: b.token, body: { messageId: sent.message.id, reason: 'inapproprie' } })).status, 201)
  assert.equal((await call('DELETE', `/messages/${sent.message.id}`, { token: a.token })).status, 200)
  const deleted = (await history()).find(m => m.id === sent.message.id)
  assert.equal(deleted.is_deleted, true)
  assert.equal(deleted.gif, null)
  const sqlite3 = require('sqlite3')
  const read = (sql) => new Promise((resolve, reject) => {
    const conn = new sqlite3.Database(path.join(tmpDir, 'test.db'), sqlite3.OPEN_READONLY)
    conn.get(sql, [sent.message.id], (err, r) => { conn.close(); err ? reject(err) : resolve(r) })
  })
  assert.equal((await read('SELECT gif_url FROM reports WHERE message_id = ?')).gif_url, gif.url)
  assert.equal((await read('SELECT gif FROM messages WHERE id = ?')).gif, null)
})

test('vocaux : envoi, formats, accès réservé aux membres, aperçus, signalement, suppression', async () => {
  const a = await register('voc_a')
  const b = await register('voc_b')
  const out = await register('voc_out')
  const conv = (await call('POST', '/conversations', { token: a.token, body: { is_group: false, members: [b.userId] } })).data
  const sa = await connect(a.token)
  const sb = await connect(b.token)
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(500, 3)])
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 3)])
  const upload = (token, body, { type = 'audio/mp4;codecs=mp4a.40.2', duration = 4200, peaks = '0,50,100', conversationId = conv.id } = {}) =>
    fetch(BASE + `/attachments/voice?conversationId=${conversationId}&duration=${duration}&peaks=${peaks}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': type }, body })
  const file = (token, id) => fetch(BASE + `/attachments/${id}`, token ? { headers: { Authorization: `Bearer ${token}` } } : {})

  // Refus : pas membre, pas du son, durée absurde, trop lourd
  assert.equal((await upload(out.token, mp4)).status, 404)
  assert.equal((await upload(a.token, Buffer.from('<script>alert(1)</script>'.repeat(9)))).status, 400)
  assert.equal((await upload(a.token, mp4, { type: 'text/html' })).status, 400)
  assert.equal((await upload(a.token, mp4, { duration: 0 })).status, 400)
  assert.equal((await upload(a.token, mp4, { duration: 3600000 })).status, 400)
  assert.equal((await upload(a.token, Buffer.concat([mp4, Buffer.alloc(6.5 * 1024 * 1024)]))).status, 413)

  const up = await upload(a.token, mp4)
  assert.equal(up.status, 201)
  const voice = await up.json()
  assert.deepEqual([voice.duration, voice.peaks], [4200, [0, 50, 100]])
  assert.deepEqual((await (await upload(a.token, webm, { type: 'audio/webm', peaks: '1,999,<b>' })).json()).peaks, []) // forme invalide : ignorée

  // Un vocal part seul ; reçu en direct, avec aperçu
  assert.equal((await emitAck(sa, 'send_message', { conversationId: conv.id, content: 'texte', attachmentId: voice.id })).ok, false)
  const got = waitFor(sb, 'new_message')
  const sent = await emitAck(sa, 'send_message', { conversationId: conv.id, content: '', attachmentId: voice.id })
  assert.equal(sent.ok, true)
  assert.deepEqual((await got).voice, { id: voice.id, duration: 4200, peaks: [0, 50, 100], available: true })
  assert.equal(sent.message.attachment, null)
  const last = (await call('GET', '/conversations', { token: b.token })).data.find(c => c.id === conv.id).last_message
  assert.deepEqual([last.has_voice, last.has_attachment], [true, false])
  const answer = await emitAck(sb, 'send_message', { conversationId: conv.id, content: 'ok', replyTo: sent.message.id })
  assert.deepEqual([answer.message.reply_to.has_voice, answer.message.reply_to.has_attachment], [true, false])
  assert.equal((await call('PATCH', `/messages/${sent.message.id}`, { token: a.token, body: { content: 'x' } })).status, 400)

  // Écoute : membres seulement, avec le bon type
  const heard = await file(b.token, voice.id)
  assert.equal(heard.status, 200)
  assert.equal(heard.headers.get('content-type'), 'audio/mp4')
  assert.deepEqual(Buffer.from(await heard.arrayBuffer()), mp4)
  assert.equal((await file(out.token, voice.id)).status, 404)
  assert.equal((await file(null, voice.id)).status, 401)

  // Signalement, puis suppression : le fichier disparaît
  assert.equal((await call('POST', '/reports', { token: b.token, body: { messageId: sent.message.id, reason: 'autre' } })).status, 201)
  assert.equal((await call('DELETE', `/messages/${sent.message.id}`, { token: a.token })).status, 200)
  assert.equal((await file(b.token, voice.id)).status, 410)
  const gone = (await call('GET', `/messages/${conv.id}`, { token: b.token })).data.messages.find(m => m.id === sent.message.id)
  assert.equal(gone.voice, null)
})
