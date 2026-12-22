import { useEffect } from 'react'

// Sur mobile, le clavier réduit la zone visible sans que 100dvh ne bouge (surtout sur iOS).
// On publie la hauteur réellement visible dans --app-height pour que la zone de saisie reste au-dessus du clavier.
export const useViewportHeight = () => {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const update = () => {
      root.style.setProperty('--app-height', `${Math.round(vv.height)}px`)
      // iOS fait défiler la page quand le clavier s'ouvre : on la remet en place
      if (vv.offsetTop > 0) window.scrollTo(0, 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
      root.style.removeProperty('--app-height')
    }
  }, [])
}
