// Noms des rooms socket.io.
// Toujours passer par ces helpers : socket.io distingue 1 (number) de "1" (string),
// et un préfixe évite les collisions entre rooms utilisateur et rooms de conversation.
const convRoom = (conversationId) => `conv_${conversationId}`
const userRoom = (userId) => `user_${userId}`

// Fait entrer les sockets déjà connectés d'un user dans la room de la conversation,
// et le prévient pour que sa liste se mette à jour.
const connectMember = (io, userId, conversationId) => {
  io.in(userRoom(userId)).socketsJoin(convRoom(conversationId))
  io.to(userRoom(userId)).emit('added_to_conversation', { conversationId })
}

// L'inverse : il n'écoute plus la conversation et sa liste la retire.
const disconnectMember = (io, userId, conversationId) => {
  io.in(userRoom(userId)).socketsLeave(convRoom(conversationId))
  io.to(userRoom(userId)).emit('removed_from_conversation', { conversationId })
}

module.exports = { convRoom, userRoom, connectMember, disconnectMember }
