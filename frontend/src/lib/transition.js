import { flushSync } from 'react-dom'
import { MOBILE_QUERY } from '../hooks/useMediaQuery'

// Change d'écran avec le glissement iOS ('push' : on ouvre, 'pop' : on revient). Sur téléphone uniquement ;
// ailleurs, ou si le navigateur ne sait pas faire, le changement est immédiat.
export const slideTo = (direction, change) => {
  const root = document.documentElement
  if (!document.startViewTransition || document.visibilityState !== 'visible' ||
      !window.matchMedia(MOBILE_QUERY).matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  root.dataset.nav = direction
  const t = document.startViewTransition(() => flushSync(change))
  t.ready.catch(() => {}) // transition remplacée par une autre : l'écran a quand même changé
  t.finished.catch(() => {}).finally(() => { delete root.dataset.nav })
}
