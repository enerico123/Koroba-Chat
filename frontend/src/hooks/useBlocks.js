import { useCallback, useEffect, useMemo, useState } from 'react'

// Personnes que j'ai bloquées : liste chargée au démarrage et mise à jour en direct (aussi depuis mes autres appareils)
export const useBlocks = (api, socket) => {
  const [blocked, setBlocked] = useState([])

  useEffect(() => {
    api.get('/blocks').then(setBlocked).catch(() => {})
  }, [api])

  useEffect(() => {
    if (!socket) return
    socket.on('blocks_updated', setBlocked)
    return () => socket.off('blocks_updated', setBlocked)
  }, [socket])

  const block = useCallback(async (userId) => { await api.put(`/blocks/${userId}`) }, [api])
  const unblock = useCallback(async (userId) => { await api.delete(`/blocks/${userId}`) }, [api])
  const blockedIds = useMemo(() => new Set(blocked.map((u) => u.id)), [blocked])

  return useMemo(() => ({ blocked, blockedIds, block, unblock }), [blocked, blockedIds, block, unblock])
}
