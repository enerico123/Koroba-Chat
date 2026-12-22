import { useCallback, useEffect, useMemo, useState } from 'react'

const TYPING_TTL_MS = 5000

// "X écrit…" : état éphémère par conversation. Une frappe expire seule au bout de 5 s
// (si l'autre perd la connexion, on ne reste pas bloqué sur "écrit…").
export const useTyping = (socket, meId, blockedIds) => {
  const [typing, setTyping] = useState({}) // { [conversationId]: { [userId]: { username, until } } }

  useEffect(() => {
    if (!socket) return

    const remove = (prev, conversationId, userId) => {
      const conv = prev[conversationId]
      if (!conv || !conv[userId]) return prev
      const { [userId]: _gone, ...rest } = conv
      return { ...prev, [conversationId]: rest }
    }

    const onTyping = ({ conversationId, userId, username, isTyping }) => {
      setTyping((prev) => {
        if (!isTyping) return remove(prev, conversationId, userId)
        return {
          ...prev,
          [conversationId]: { ...prev[conversationId], [userId]: { username, until: Date.now() + TYPING_TTL_MS } }
        }
      })
    }
    // Quand quelqu'un envoie son message, il n'est plus en train d'écrire
    const onNewMessage = (m) => setTyping((prev) => remove(prev, m.conversationId, m.sender_id))

    socket.on('typing', onTyping)
    socket.on('new_message', onNewMessage)

    const timer = setInterval(() => {
      const now = Date.now()
      setTyping((prev) => {
        let changed = false
        const next = {}
        for (const [convId, users] of Object.entries(prev)) {
          const alive = Object.fromEntries(Object.entries(users).filter(([, t]) => t.until > now))
          if (Object.keys(alive).length !== Object.keys(users).length) changed = true
          next[convId] = alive
        }
        return changed ? next : prev
      })
    }, 1000)

    return () => {
      socket.off('typing', onTyping)
      socket.off('new_message', onNewMessage)
      clearInterval(timer)
    }
  }, [socket])

  // Pseudos des gens qui écrivent dans cette conversation (ni moi depuis un autre appareil, ni une personne bloquée)
  const typingNames = useCallback(
    (conversationId) => Object.entries(typing[conversationId] || {})
      .filter(([id]) => Number(id) !== meId && !blockedIds.has(Number(id)))
      .map(([, t]) => t.username),
    [typing, meId, blockedIds]
  )

  const sendTyping = useCallback(
    (conversationId, isTyping) => socket?.emit('typing', { conversationId, isTyping }),
    [socket]
  )

  return useMemo(() => ({ typingNames, sendTyping }), [typingNames, sendTyping])
}

// "Alice écrit…", "Alice et Bob écrivent…", "3 personnes écrivent…"
export const typingLabel = (names) => {
  if (names.length === 0) return null
  if (names.length === 1) return `${names[0]} écrit…`
  if (names.length === 2) return `${names[0]} et ${names[1]} écrivent…`
  return `${names.length} personnes écrivent…`
}
