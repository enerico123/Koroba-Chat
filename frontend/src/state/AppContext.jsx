import { createContext, useCallback, useContext, useMemo, useState, useEffect } from 'react'
import { createApi } from '../api/client'
import { useSocket } from '../hooks/useSocket'
import { useConversations } from '../hooks/useConversations'
import { usePresence } from '../hooks/usePresence'
import { useTyping } from '../hooks/useTyping'

const AppContext = createContext(null)

export const useApp = () => {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp doit être utilisé dans <AppProvider>')
  return ctx
}

// Fournit à toute l'app : client API, socket, utilisateur courant et conversations.
export function AppProvider({ session, onLogout, children }) {
  const api = useMemo(
    () => createApi({ getToken: () => session.token, onUnauthorized: onLogout }),
    [session.token, onLogout]
  )
  const { socket, connected } = useSocket(session.token, onLogout)
  const [me, setMe] = useState({ id: session.userId, username: null })
  const conversationsState = useConversations(api, socket, session.userId)
  const presence = usePresence(socket)
  // Message à afficher après un clic sur un résultat de recherche (la conversation s'ouvre, puis on y saute)
  const [focusTarget, setFocusTarget] = useState(null)
  const { setActiveId } = conversationsState
  const openMessage = useCallback((conversationId, messageId) => {
    setActiveId(conversationId)
    setFocusTarget({ conversationId, messageId, nonce: Date.now() })
  }, [setActiveId])
  const clearFocusTarget = useCallback(() => setFocusTarget(null), [])
  const typing = useTyping(socket)

  useEffect(() => {
    api.get(`/users/${session.userId}`)
      .then((user) => setMe(user))
      .catch(() => {})
  }, [api, session.userId])

  const value = useMemo(
    () => ({ api, socket, connected, me, setMe, onLogout, presence, focusTarget, openMessage, clearFocusTarget, ...typing, ...conversationsState }),
    [api, socket, connected, me, onLogout, presence, focusTarget, openMessage, clearFocusTarget, typing, conversationsState]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
