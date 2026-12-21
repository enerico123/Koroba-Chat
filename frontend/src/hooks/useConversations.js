import { useCallback, useEffect, useState } from 'react'

// Liste des conversations + conversation ouverte.
export const useConversations = (api, socket) => {
  const [conversations, setConversations] = useState([])
  const [activeId, setActiveId] = useState(null)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    try {
      const data = await api.get('/conversations')
      if (Array.isArray(data)) setConversations(data)
    } catch { /* on garde la liste actuelle */ } finally {
      setLoaded(true)
    }
  }, [api])

  useEffect(() => { reload() }, [reload])

  useEffect(() => {
    if (!socket) return
    socket.on('added_to_conversation', reload)
    socket.on('connect', reload) // après une coupure, on a pu rater des événements
    return () => {
      socket.off('added_to_conversation', reload)
      socket.off('connect', reload)
    }
  }, [socket, reload])

  const createGroup = useCallback(async (name) => {
    const conv = await api.post('/conversations', { name, is_group: true, members: [] })
    await reload()
    setActiveId(conv.id)
    return conv
  }, [api, reload])

  const active = conversations.find(c => c.id === activeId) || null

  return { conversations, active, activeId, setActiveId, reload, createGroup, loaded }
}
