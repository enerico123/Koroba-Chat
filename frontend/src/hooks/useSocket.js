import { useEffect, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { SOCKET_URL } from '../config'

// UNE seule connexion WebSocket pour toute l'app. `connected` permet d'afficher "reconnexion…".
export const useSocket = (token, onInvalidToken) => {
  const [socket, setSocket] = useState(null)
  const [connected, setConnected] = useState(false)
  const invalidRef = useRef(onInvalidToken)
  invalidRef.current = onInvalidToken

  useEffect(() => {
    if (!token) return

    const s = io(SOCKET_URL, { auth: { token } })
    s.on('connect', () => setConnected(true))
    s.on('disconnect', () => setConnected(false))
    s.on('connect_error', (err) => {
      if (err.message === 'Token invalide') invalidRef.current?.()
    })
    setSocket(s)

    return () => {
      s.disconnect()
      setSocket(null)
      setConnected(false)
    }
  }, [token])

  return { socket, connected }
}
