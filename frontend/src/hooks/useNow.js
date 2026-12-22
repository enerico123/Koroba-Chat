import { useEffect, useState } from 'react'

// Date courante rafraîchie régulièrement : garde "il y a 5 min" à jour sans recharger.
export const useNow = (intervalMs = 30000) => {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}
