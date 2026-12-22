import { useCallback, useEffect, useState } from 'react'
import { useApp } from '../state/AppContext'

// Messages de la conversation ouverte : chargement + temps réel + envoi.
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

    const onNewMessage = (message) => {
      if (Number(message.conversationId) !== Number(conversationId)) return
      setMessages(prev => (prev.some(m => m.id === message.id) ? prev : [...prev, message]))
    }
    socket.on('new_message', onNewMessage)
    return () => socket.off('new_message', onNewMessage)
  }, [socket, conversationId])

  // Renvoie { ok, error }
  const send = useCallback((content) => new Promise((resolve) => {
    if (!socket) return resolve({ ok: false, error: 'Hors ligne' })
    socket.emit('send_message', { conversationId, content }, (reply) => {
      resolve(reply?.ok ? { ok: true } : { ok: false, error: reply?.error || "Le message n'a pas pu être envoyé" })
    })
  }), [socket, conversationId])

  return { messages, loading, error, send }
}
