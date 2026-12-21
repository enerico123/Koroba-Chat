import { useEffect, useState } from 'react'

// true quand l'utilisateur regarde vraiment la page (onglet visible ET fenêtre au premier plan).
// Sert à ne marquer les messages comme lus que s'ils ont pu être vus.
const isActive = () => document.visibilityState === 'visible' && document.hasFocus()

export const usePageActive = () => {
  const [active, setActive] = useState(isActive)

  useEffect(() => {
    const update = () => setActive(isActive())
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    window.addEventListener('blur', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('blur', update)
    }
  }, [])

  return active
}
