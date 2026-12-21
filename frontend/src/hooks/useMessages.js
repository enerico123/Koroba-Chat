import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../state/AppContext'

// Messages de la conversation ouverte : chargement + temps réel + envoi / modification / suppression.
export const useMessages = (conversationId) => {
  const { api, socket } = useApp()
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    setMessages([])
    setError(null)
    if (!conversationId) return

    let cancelled = false // évite d'afficher les messages d'une ancienne conversation
    setLoading(true)
    api.get(`/messages/${conversationId}`)
      .then((data) => { if (!cancelled && Array.isArray(data)) setMessages(data) })
      .catch((err) => { if (!cancelled) setError(err.message) })
      .finally(() => { if (!cancelled) setLoading(false) })

    return () => { cancelled = true }
  }, [api, conversationId])

  useEffect(() => {
    if (!socket || !conversationId) return
    const here = (id) => Number(id) === Number(conversationId)

    const onNewMessage = (message) => {
      if (!here(message.conversationId)) return
      setMessages(prev => (prev.some(m => m.id === message.id) ? prev : [...prev, message]))
    }

    // Message modifié : on remplace, et on met à jour les citations qui le référencent
    const onUpdated = (message) => {
      if (!here(message.conversationId)) return
      setMessages(prev => prev.map(m => {
        if (m.id === message.id) return message
        if (m.reply_to?.id === message.id) return { ...m, reply_to: { ...m.reply_to, content: message.content.slice(0, 200) } }
        return m
      }))
    }

    // Message supprimé : il reste une trace "supprimé", son contenu a disparu partout
    const onDeleted = ({ id, conversationId: convId }) => {
      if (!here(convId)) return
      setMessages(prev => prev.map(m => {
        if (m.id === id) return { ...m, is_deleted: true, content: null }
        if (m.reply_to?.id === id) return { ...m, reply_to: { ...m.reply_to, is_deleted: true, content: null } }
        return m
      }))
    }

    const onReaction = ({ messageId, conversationId: convId, reactions }) => {
      if (!here(convId)) return
      setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, reactions } : m)))
    }

    socket.on('new_message', onNewMessage)
    socket.on('reaction_updated', onReaction)
    socket.on('message_updated', onUpdated)
    socket.on('message_deleted', onDeleted)
    return () => {
      socket.off('new_message', onNewMessage)
      socket.off('reaction_updated', onReaction)
      socket.off('message_updated', onUpdated)
      socket.off('message_deleted', onDeleted)
    }
  }, [socket, conversationId])

  // Renvoie { ok, error }
  const send = useCallback((content, replyTo = null) => new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, error: 'Hors ligne' })
    socket.emit('send_message', { conversationId, content, replyTo }, (reply) => {
      resolve(reply?.ok ? { ok: true } : { ok: false, error: reply?.error || "Le message n'a pas pu être envoyé" })
    })
  }), [socket, conversationId])

  const edit = useCallback(async (messageId, content) => {
    try {
      await api.patch(`/messages/${messageId}`, { content })
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err.message }
    }
  }, [api])

  // Pose / retire sa réaction (le serveur diffuse le nouvel état à tout le monde, nous compris)
  const react = useCallback(async (messageId, emoji) => {
    try {
      await api.post(`/messages/${messageId}/reactions`, { emoji })
    } catch { /* échec silencieux : l'état affiché reste celui du serveur */ }
  }, [api])

  const remove = useCallback((messageId) => api.delete(`/messages/${messageId}`), [api])

  return { messages, loading, error, send, edit, remove, react }
}
