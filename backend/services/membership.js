const db = require('../database')

// true si userId fait partie de la conversation
const isMember = (conversationId, userId) =>
  new Promise((resolve, reject) => {
    db.get(
      'SELECT 1 AS ok FROM conversation_members WHERE conversation_id = ? AND user_id = ?',
      [conversationId, userId],
      (err, row) => (err ? reject(err) : resolve(!!row))
    )
  })

// ids de toutes les conversations d'un user
const getConversationIds = (userId) =>
  new Promise((resolve, reject) => {
    db.all(
      'SELECT conversation_id FROM conversation_members WHERE user_id = ?',
      [userId],
      (err, rows) => (err ? reject(err) : resolve(rows.map(r => r.conversation_id)))
    )
  })

// ids de tous les membres d'une conversation
const getMemberIds = (conversationId) =>
  new Promise((resolve, reject) => {
    db.all(
      'SELECT user_id FROM conversation_members WHERE conversation_id = ?',
      [conversationId],
      (err, rows) => (err ? reject(err) : resolve(rows.map(r => r.user_id)))
    )
  })

module.exports = { isMember, getConversationIds, getMemberIds }
