import { useEffect, useRef } from 'react'
import { playDing, soundEnabled } from '../lib/alerts'

const BASE_TITLE = 'Koroba-Chat'

// Alertes dans l'appli : pastille sur l'icône / titre de l'onglet, son, et visibilité envoyée au serveur
// (le serveur n'envoie une notification push que si l'appli n'est pas visible).
export const useAlerts = ({ socket, conversations, activeId, meId, pageActive }) => {
  const total = conversations.reduce((n, c) => n + (c.id === activeId && pageActive ? 0 : c.unread_count || 0), 0)

  useEffect(() => {
    document.title = total > 0 ? `(${total > 99 ? '99+' : total}) ${BASE_TITLE}` : BASE_TITLE
    if ('setAppBadge' in navigator) {
      if (total > 0) navigator.setAppBadge(total).catch(() => {})
      else navigator.clearAppBadge?.().catch(() => {})
    }
  }, [total])

  // Visibilité : envoyée à la connexion et à chaque changement
  useEffect(() => {
    if (!socket) return
    const send = () => socket.emit('visibility', document.visibilityState === 'visible')
    send()
    socket.on('connect', send)
    document.addEventListener('visibilitychange', send)
    return () => {
      socket.off('connect', send)
      document.removeEventListener('visibilitychange', send)
    }
  }, [socket])

  const stateRef = useRef({})
  stateRef.current = { activeId, meId, pageActive }
  useEffect(() => {
    if (!socket) return
    const onMessage = (m) => {
      const s = stateRef.current
      if (m.sender_id === s.meId || m.type === 'system') return
      if (m.conversationId === s.activeId && s.pageActive) return
      if (soundEnabled()) playDing()
    }
    socket.on('new_message', onMessage)
    return () => socket.off('new_message', onMessage)
  }, [socket])
}
