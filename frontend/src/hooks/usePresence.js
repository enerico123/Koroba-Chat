import { useEffect, useMemo, useState } from 'react'

// Qui est en ligne (parmi les gens avec qui on partage une conversation) et "vu pour la dernière fois".
export const usePresence = (socket) => {
  const [online, setOnline] = useState(() => new Set())
  const [lastSeen, setLastSeen] = useState({})

  useEffect(() => {
    if (!socket) return

    // Reçu à chaque (re)connexion : état complet, remplace tout ce qu'on croyait savoir
    const onSnapshot = ({ online: ids }) => setOnline(new Set(ids))

    const onPresence = ({ userId, online: isOnline, last_seen }) => {
      setOnline((prev) => {
        const next = new Set(prev)
        if (isOnline) next.add(userId)
        else next.delete(userId)
        return next
      })
      if (!isOnline && last_seen) setLastSeen((prev) => ({ ...prev, [userId]: last_seen }))
    }

    socket.on('presence_snapshot', onSnapshot)
    socket.on('presence', onPresence)
    return () => {
      socket.off('presence_snapshot', onSnapshot)
      socket.off('presence', onPresence)
    }
  }, [socket])

  return useMemo(() => ({ online, lastSeen }), [online, lastSeen])
}
