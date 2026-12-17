// Noms des rooms socket.io.
// Toujours passer par ces helpers : socket.io distingue 1 (number) de "1" (string),
// et un préfixe évite les collisions entre rooms utilisateur et rooms de conversation.
const convRoom = (conversationId) => `conv_${conversationId}`
const userRoom = (userId) => `user_${userId}`

module.exports = { convRoom, userRoom }
