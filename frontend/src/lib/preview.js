// Texte d'aperçu du dernier message dans la liste des conversations.
export const previewText = (conversation, meId) => {
  const m = conversation.last_message
  if (!m) return 'Aucun message'
  if (m.is_deleted) return 'Message supprimé'
  if (m.type === 'system') return m.content
  const caption = (m.content || '').replace(/\s+/g, ' ').trim()
  const text = m.has_attachment ? `📷 ${caption || 'Photo'}` : caption
  if (m.sender_id === meId) return `Vous : ${text}`
  return conversation.is_group ? `${m.username} : ${text}` : text
}
