import { createContext, useCallback, useContext, useMemo, useRef, useState, useEffect } from 'react'
import { createApi } from '../api/client'
import { useSocket } from '../hooks/useSocket'
import { useConversations } from '../hooks/useConversations'
import { useBlocks } from '../hooks/useBlocks'
import { usePresence } from '../hooks/usePresence'
import { useTyping } from '../hooks/useTyping'
import { useAlerts } from '../hooks/useAlerts'
import { useOutbox } from '../hooks/useOutbox'
import { usePageActive } from '../hooks/usePageActive'
import { detachPush, refreshPush } from '../lib/push'

const AppContext = createContext(null)

export const useApp = () => {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp doit être utilisé dans <AppProvider>')
  return ctx
}

// Fournit à toute l'app : client API, socket, utilisateur courant et conversations.
export function AppProvider({ session, onLogout, onToken, children }) {
  const api = useMemo(
    () => createApi({ getToken: () => session.token, onUnauthorized: onLogout }),
    [session.token, onLogout]
  )
  const { socket, connected } = useSocket(session.token, onLogout)
  const [me, setMe] = useState({ id: session.userId, username: null })
  const conversationsState = useConversations(api, socket, session.userId)
  const blocksState = useBlocks(api, socket)
  const presence = usePresence(socket)
  // Clé Giphy (null : les GIFs ne sont pas activés sur ce serveur, on ne les propose pas)
  const [gifKey, setGifKey] = useState(null)
  useEffect(() => {
    let alive = true
    api.get('/gifs/config').then((c) => alive && setGifKey(c.apiKey)).catch(() => {})
    return () => { alive = false }
  }, [api, connected]) // relu à chaque reconnexion : pas besoin de recharger l'appli après l'activation
  // Message à afficher après un clic sur un résultat de recherche (la conversation s'ouvre, puis on y saute)
  const [focusTarget, setFocusTarget] = useState(null)
  const { setActiveId } = conversationsState
  const openMessage = useCallback((conversationId, messageId) => {
    setActiveId(conversationId)
    setFocusTarget({ conversationId, messageId, nonce: Date.now() })
  }, [setActiveId])
  const clearFocusTarget = useCallback(() => setFocusTarget(null), [])
  // Versions des photos de profil reçues en direct (userId → version | null) ; prennent le dessus sur celles de l'API
  const [avatarVersions, setAvatarVersions] = useState({})
  const setAvatarVersion = useCallback((id, v) => setAvatarVersions(prev => ({ ...prev, [id]: v })), [])
  useEffect(() => {
    if (!socket) return
    const onAvatar = ({ userId, v }) => setAvatarVersion(userId, v)
    const onProfile = ({ userId, username }) => setMe((m) => (m.id === userId ? { ...m, username } : m))
    socket.on('avatar_updated', onAvatar)
    socket.on('profile_updated', onProfile)
    return () => { socket.off('avatar_updated', onAvatar); socket.off('profile_updated', onProfile) }
  }, [socket, setAvatarVersion])
  // Messages en cours d'envoi (file d'attente) ; les écrans s'abonnent pour recevoir les messages confirmés par le serveur
  const delivered = useRef(new Set())
  const onDelivered = useCallback((message) => delivered.current.forEach(fn => fn(message)), [])
  const subscribeDelivered = useCallback((fn) => { delivered.current.add(fn); return () => delivered.current.delete(fn) }, [])
  const outboxState = useOutbox(socket, connected, session.userId, onDelivered)
  const typing = useTyping(socket, session.userId, blocksState.blockedIds)
  const pageActive = usePageActive()
  useAlerts({ socket, conversations: conversationsState.conversations, activeId: conversationsState.activeId, meId: session.userId, pageActive })

  // Déconnexion voulue : cet appareil arrête de recevoir les notifications de ce compte
  const logout = useCallback(async () => {
    await detachPush(api)
    onLogout()
  }, [api, onLogout])

  // Notification touchée : ouvre la conversation (appli déjà ouverte : message du service worker ; sinon : ?c=ID)
  useEffect(() => {
    refreshPush(api)
    const open = (id) => { if (Number.isInteger(id) && id > 0) setActiveId(id) }
    const params = new URLSearchParams(window.location.search)
    if (params.has('c')) {
      open(Number(params.get('c')))
      window.history.replaceState(null, '', window.location.pathname)
    }
    const onMessage = (e) => { if (e.data?.type === 'open-conversation') open(Number(e.data.conversationId)) }
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [api, setActiveId])

  useEffect(() => {
    api.get(`/users/${session.userId}`)
      .then((user) => setMe(user))
      .catch(() => {})
  }, [api, session.userId])

  const value = useMemo(
    () => ({ api, socket, connected, me, setMe, gifKey, onLogout: logout, refreshToken: onToken, ...outboxState, subscribeDelivered, avatarVersions, setAvatarVersion, presence, focusTarget, openMessage, clearFocusTarget, ...typing, ...conversationsState, ...blocksState }),
    [api, socket, connected, me, gifKey, logout, onToken, outboxState, subscribeDelivered, avatarVersions, setAvatarVersion, presence, focusTarget, openMessage, clearFocusTarget, typing, conversationsState, blocksState]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
