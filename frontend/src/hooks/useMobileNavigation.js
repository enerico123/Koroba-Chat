import { useCallback, useEffect } from 'react'
import { useApp } from '../state/AppContext'
import { useIsMobile } from './useMediaQuery'

// Sur mobile, liste et discussion sont deux "écrans". Ouvrir une discussion ajoute une entrée à l'historique,
// pour que le bouton retour du téléphone (ou le geste de retour) revienne à la liste au lieu de quitter l'appli.
export const useMobileNavigation = () => {
  const { activeId, setActiveId } = useApp()
  const mobile = useIsMobile()

  useEffect(() => {
    if (!mobile) return
    if (activeId && !window.history.state?.chat) window.history.pushState({ chat: true }, '')
  }, [mobile, activeId])

  useEffect(() => {
    if (!mobile) return
    const onPop = (e) => { if (!e.state?.chat) setActiveId(null, { animate: !e.hasUAVisualTransition }) }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [mobile, setActiveId])

  // Bouton "retour" de l'en-tête
  return useCallback(() => {
    if (window.history.state?.chat) window.history.back()
    else setActiveId(null)
  }, [setActiveId])
}
