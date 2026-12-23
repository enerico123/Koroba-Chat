import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../state/AppContext'

const PAGE = 50

// Messages de la conversation ouverte : historique paginé, temps réel, rattrapage après une coupure,
// et actions (envoyer / modifier / supprimer / réagir).
//
// L'écran peut montrer le bas de la conversation (cas normal) ou une fenêtre "au milieu" (après un clic
// sur un résultat de recherche) : hasMoreAfter vaut alors true et les nouveaux messages ne sont pas
// ajoutés à la volée (ça créerait un trou) — on les charge en descendant, ou via "Revenir en bas".
export const useMessages = (conversationId) => {
  const { api, socket, me, outbox, enqueue, subscribeDelivered, blockedIds } = useApp()
  const [messages, setMessages] = useState([])
  const [hasMoreBefore, setHasMoreBefore] = useState(false)
  const [hasMoreAfter, setHasMoreAfter] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [loadingNewer, setLoadingNewer] = useState(false)
  const [error, setError] = useState(null)

  // Valeurs lues par les écouteurs et les fonctions asynchrones sans les resouscrire à chaque rendu
  const ref = useRef({ messages: [], hasMoreAfter: false, busyOlder: false, busyNewer: false, request: 0 })
  ref.current.messages = messages
  ref.current.hasMoreAfter = hasMoreAfter

  // Dernière page de chaque discussion déjà ouverte (en mémoire, oubliée à la déconnexion)
  const pages = useRef(new Map())

  const url = useCallback((query) => `/messages/${conversationId}?${query}`, [conversationId])

  // Chaque chargement "remplaçant" la liste prend un numéro : si on change de conversation entre-temps,
  // la réponse en retard est ignorée.
  const replaceWith = useCallback(async (query) => {
    const request = ++ref.current.request
    setLoading(true)
    setError(null)
    try {
      const page = await api.get(url(query))
      if (request !== ref.current.request) return false
      setMessages(page.messages)
      setHasMoreBefore(page.has_more_before)
      setHasMoreAfter(page.has_more_after)
      return true
    } catch (err) {
      if (request === ref.current.request) setError(err.message)
      return false
    } finally {
      if (request === ref.current.request) setLoading(false)
    }
  }, [api, url])

  const loadLatest = useCallback(() => replaceWith(`limit=${PAGE}`), [replaceWith])
  const loadAround = useCallback((messageId) => replaceWith(`around=${messageId}&limit=${PAGE}`), [replaceWith])

  useEffect(() => {
    const known = pages.current.get(conversationId)
    setMessages(known?.messages || [])
    setHasMoreBefore(known?.hasMoreBefore || false)
    setHasMoreAfter(false)
    setError(null)
    ref.current.busyOlder = ref.current.busyNewer = false
    if (!conversationId) { ref.current.request++; return }
    loadLatest()
    return () => { ref.current.request++ }
  }, [conversationId, loadLatest])

  useEffect(() => {
    if (loading || hasMoreAfter || !messages.length || Number(messages[0].conversationId) !== Number(conversationId)) return
    pages.current.set(conversationId, { messages: messages.slice(-PAGE), hasMoreBefore: hasMoreBefore || messages.length > PAGE })
  }, [messages, loading, hasMoreAfter, hasMoreBefore, conversationId])

  // Remonter l'historique
  const loadOlder = useCallback(async () => {
    const { messages: current, busyOlder, request } = ref.current
    if (busyOlder || current.length === 0) return
    ref.current.busyOlder = true
    setLoadingOlder(true)
    try {
      const page = await api.get(url(`before=${current[0].id}&limit=${PAGE}`))
      if (request !== ref.current.request) return
      setMessages(prev => [...page.messages.filter(m => !prev.some(p => p.id === m.id)), ...prev])
      setHasMoreBefore(page.has_more_before)
    } catch { /* on réessaiera au prochain défilement */ } finally {
      ref.current.busyOlder = false
      setLoadingOlder(false)
    }
  }, [api, url])

  // Descendre (quand on est dans une fenêtre "au milieu") ou rattraper après une coupure
  const loadNewer = useCallback(async () => {
    const { messages: current, busyNewer, request } = ref.current
    if (busyNewer || current.length === 0) return
    ref.current.busyNewer = true
    setLoadingNewer(true)
    try {
      const page = await api.get(url(`after=${current[current.length - 1].id}&limit=${PAGE}`))
      if (request !== ref.current.request) return
      setMessages(prev => [...prev, ...page.messages.filter(m => !prev.some(p => p.id === m.id))])
      setHasMoreAfter(page.has_more_after)
    } catch { /* idem */ } finally {
      ref.current.busyNewer = false
      setLoadingNewer(false)
    }
  }, [api, url])

  useEffect(() => {
    if (!socket || !conversationId) return
    const here = (id) => Number(id) === Number(conversationId)

    const unsubscribe = subscribeDelivered((message) => {
      if (!here(message.conversationId) || ref.current.hasMoreAfter) return
      setMessages(prev => (prev.some(m => m.id === message.id) ? prev : [...prev, message]))
    })

    const onNewMessage = (message) => {
      if (!here(message.conversationId)) return
      if (ref.current.hasMoreAfter) return // on n'est pas en bas : il sera chargé en descendant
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
        if (m.id === id) return { ...m, is_deleted: true, content: null, reactions: [] }
        if (m.reply_to?.id === id) return { ...m, reply_to: { ...m.reply_to, is_deleted: true, content: null } }
        return m
      }))
    }

    const onReaction = ({ messageId, conversationId: convId, reactions }) => {
      if (!here(convId)) return
      setMessages(prev => prev.map(m => (m.id === messageId ? { ...m, reactions } : m)))
    }

    // Reconnexion : on récupère ce qui a été envoyé pendant la coupure
    const onReconnect = () => {
      if (ref.current.messages.length > 0) loadNewerUntilEnd()
    }
    const loadNewerUntilEnd = async () => {
      const request = ref.current.request
      for (let i = 0; i < 10; i++) { // 10 pages max (500 messages) : au-delà, on repart du bas
        const before = ref.current.messages.length
        await loadNewer()
        if (request !== ref.current.request) return
        if (!ref.current.hasMoreAfter || ref.current.messages.length === before) return
      }
      loadLatest()
    }

    // Changement de pseudo : les messages déjà affichés prennent le nouveau nom
    const onProfile = ({ userId, username }) => setMessages(prev => prev.map(m => {
      if (m.sender_id === userId) return { ...m, username }
      if (m.reply_to?.sender_id === userId) return { ...m, reply_to: { ...m.reply_to, username } }
      return m
    }))
    socket.on('profile_updated', onProfile)
    socket.on('new_message', onNewMessage)
    socket.on('message_updated', onUpdated)
    socket.on('message_deleted', onDeleted)
    socket.on('reaction_updated', onReaction)
    socket.on('connect', onReconnect)
    return () => {
      unsubscribe()
      socket.off('profile_updated', onProfile)
      socket.off('new_message', onNewMessage)
      socket.off('message_updated', onUpdated)
      socket.off('message_deleted', onDeleted)
      socket.off('reaction_updated', onReaction)
      socket.off('connect', onReconnect)
    }
  }, [socket, conversationId, loadNewer, loadLatest, subscribeDelivered])

  // Envoi : le message s'affiche tout de suite (« envoi… ») et part via la file d'attente (voir useOutbox)
  const send = useCallback(async (content, replyTo = null, media = {}) => { // media : { attachment } | { gif } | { voice }
    enqueue({ conversationId, content, replyTo, ...media })
    return { ok: true }
  }, [enqueue, conversationId])

  // Liste affichée = messages du serveur + messages en cours d'envoi (pas ceux déjà arrivés du serveur : même client_id)
  // Les messages des personnes que j'ai bloquées sont masqués (les miens restent)
  const visible = useMemo(() => messages.filter(m => !blockedIds.has(m.sender_id) || m.sender_id === me.id), [messages, blockedIds, me.id])
  const shown = useMemo(() => {
    if (hasMoreAfter) return visible
    const pending = outbox
      .filter(o => o.conversationId === conversationId && !visible.some(m => m.client_id === o.clientId))
      .map(o => ({
        id: `local-${o.clientId}`, local: true, clientId: o.clientId, status: o.status, error: o.error,
        conversationId: o.conversationId, type: 'text', sender_id: me.id, username: me.username,
        content: o.content, attachment: o.attachment ? { ...o.attachment, available: true } : null, gif: o.gif || null, voice: o.voice || null, created_at: o.createdAt, edited_at: null, is_deleted: false, reactions: [],
        reply_to: o.replyTo ? { ...o.replyTo, is_deleted: false } : null
      }))
    return pending.length ? [...visible, ...pending] : visible
  }, [visible, outbox, conversationId, hasMoreAfter, me.id, me.username])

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

  return {
    messages: shown, hasMoreBefore, hasMoreAfter, loading, loadingOlder, loadingNewer, error,
    loadOlder, loadNewer, loadLatest, loadAround, send, edit, remove, react
  }
}
