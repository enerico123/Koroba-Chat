import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { usePageActive } from './usePageActive'
import { slideTo } from '../lib/transition'

// Liste des conversations (non lus, dernier message, tri par activité) + conversation ouverte.
export const useConversations = (api, socket, meId) => {
  const [conversations, setConversations] = useState([])
  const [activeId, setActiveIdNow] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [updateTick, setUpdateTick] = useState(0) // +1 à chaque changement d'une conversation (membres, nom…)
  const pageActive = usePageActive()

  // Les écouteurs socket lisent ces refs : pas besoin de se réabonner à chaque changement
  const activeIdRef = useRef(null)
  const pageActiveRef = useRef(pageActive)
  const conversationsRef = useRef([])
  activeIdRef.current = activeId
  pageActiveRef.current = pageActive
  conversationsRef.current = conversations

  // Ouvrir / quitter une discussion : glissement d'écran sur téléphone (sauf si le système l'a déjà animé)
  const setActiveId = useCallback((id, { animate = true } = {}) => {
    const change = () => setActiveIdNow(id)
    if (animate && !id !== !activeIdRef.current) slideTo(id ? 'push' : 'pop', change)
    else change()
  }, [])

  const reload = useCallback(async () => {
    try {
      const data = await api.get('/conversations')
      if (Array.isArray(data)) setConversations(data)
    } catch { /* on garde la liste actuelle */ } finally {
      setLoaded(true)
    }
  }, [api])

  useEffect(() => { reload() }, [reload])

  const patch = useCallback((conversationId, changes) => {
    setConversations(prev => prev.map(c => (c.id === conversationId ? { ...c, ...changes } : c)))
  }, [])

  // Marque une conversation comme lue (affichage immédiat, puis confirmation du serveur)
  const markRead = useCallback(async (conversationId) => {
    patch(conversationId, { unread_count: 0 })
    try {
      const { last_read_message_id } = await api.post(`/conversations/${conversationId}/read`, {})
      patch(conversationId, { last_read_message_id })
    } catch { /* le prochain rechargement corrigera */ }
  }, [api, patch])

  useEffect(() => {
    if (!socket) return

    const onNewMessage = (m) => {
      const conv = conversationsRef.current.find(c => c.id === Number(m.conversationId))
      if (!conv) return reload() // conversation inconnue (ajout tout juste reçu)

      const mine = m.sender_id === meId
      const viewing = activeIdRef.current === conv.id && pageActiveRef.current
      const updated = {
        ...conv,
        last_message: {
          id: m.id, sender_id: m.sender_id, username: m.username,
          content: m.content, has_attachment: !!m.attachment, has_gif: !!m.gif, has_voice: !!m.voice, is_deleted: false, type: m.type || 'text', created_at: m.created_at
        },
        unread_count: mine || viewing || m.type === 'system' ? conv.unread_count : conv.unread_count + 1
      }
      // La conversation active remonte en tête de liste
      setConversations(prev => [updated, ...prev.filter(c => c.id !== conv.id)])
      if (viewing && !mine && m.type !== 'system') markRead(conv.id)
    }

    const onConversationRead = ({ conversationId, lastReadMessageId }) =>
      patch(conversationId, { unread_count: 0, last_read_message_id: lastReadMessageId })

    const onUpdated = () => { reload(); setUpdateTick(t => t + 1) }
    const onRemoved = ({ conversationId }) => {
      setConversations(prev => prev.filter(c => c.id !== conversationId))
      setActiveIdNow(current => (current === conversationId ? null : current))
    }

    // Le dernier message a été modifié ou supprimé : l'aperçu suit
    const onMessageUpdated = (m) => {
      setConversations(prev => prev.map(c =>
        c.id === Number(m.conversationId) && c.last_message?.id === m.id
          ? { ...c, last_message: { ...c.last_message, content: m.content.slice(0, 140) } }
          : c))
    }
    const onMessageDeleted = ({ id, conversationId }) => {
      setConversations(prev => prev.map(c =>
        c.id === conversationId && c.last_message?.id === id
          ? { ...c, last_message: { ...c.last_message, content: null, is_deleted: true } }
          : c))
      reload() // le nombre de non lus a pu changer
    }

    socket.on('added_to_conversation', reload)
    socket.on('message_updated', onMessageUpdated)
    socket.on('message_deleted', onMessageDeleted)
    socket.on('conversation_updated', onUpdated)
    socket.on('removed_from_conversation', onRemoved)
    socket.on('connect', reload) // après une coupure, on a pu rater des événements
    socket.on('new_message', onNewMessage)
    socket.on('conversation_read', onConversationRead)
    socket.on('profile_updated', onUpdated) // quelqu'un a changé de pseudo : les titres suivent
    const onMuted = ({ conversationId, muted }) => patch(conversationId, { muted }) // sourdine changée depuis un autre appareil
    socket.on('conversation_muted', onMuted)
    return () => {
      socket.off('conversation_muted', onMuted)
      socket.off('profile_updated', onUpdated)
      socket.off('added_to_conversation', reload)
      socket.off('message_updated', onMessageUpdated)
      socket.off('message_deleted', onMessageDeleted)
      socket.off('conversation_updated', onUpdated)
      socket.off('removed_from_conversation', onRemoved)
      socket.off('connect', reload)
      socket.off('new_message', onNewMessage)
      socket.off('conversation_read', onConversationRead)
    }
  }, [socket, reload, patch, markRead, meId])

  // Ouvrir une conversation (ou revenir sur la page) avec des non lus → on les marque lus
  const active = conversations.find(c => c.id === activeId) || null
  const activeUnread = active?.unread_count || 0
  useEffect(() => {
    if (activeId && pageActive && activeUnread > 0) markRead(activeId)
  }, [activeId, pageActive, activeUnread, markRead])

  // Sourdine : plus de notification ni de son pour cette discussion (affichage immédiat, annulé si le serveur refuse)
  const setMuted = useCallback(async (conversationId, muted) => {
    patch(conversationId, { muted })
    try {
      await api.put(`/conversations/${conversationId}/mute`, { muted })
    } catch {
      patch(conversationId, { muted: !muted })
    }
  }, [api, patch])

  const createGroup = useCallback(async (name, memberIds = []) => {
    const conv = await api.post('/conversations', { name, is_group: true, members: memberIds })
    await reload()
    setActiveId(conv.id)
    return conv
  }, [api, reload, setActiveId])

  // Ouvre la discussion privée avec quelqu'un (la crée si elle n'existe pas encore)
  const startDirect = useCallback(async (userId) => {
    const conv = await api.post('/conversations', { is_group: false, members: [userId] })
    await reload()
    setActiveId(conv.id)
    return conv
  }, [api, reload, setActiveId])

  const totalUnread = useMemo(() => conversations.reduce((sum, c) => sum + c.unread_count, 0), [conversations])

  return useMemo(
    () => ({ conversations, active, activeId, setActiveId, reload, setMuted, createGroup, startDirect, loaded, totalUnread, updateTick }),
    [conversations, active, activeId, setActiveId, reload, setMuted, createGroup, startDirect, loaded, totalUnread, updateTick]
  )
}
