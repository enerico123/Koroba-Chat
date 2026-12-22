import { useEffect, useState } from 'react'

// true tant que la requête CSS correspond (ex. '(max-width: 768px)'), mis à jour en direct
export const useMediaQuery = (query) => {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mql = window.matchMedia(query)
    const onChange = () => setMatches(mql.matches)
    onChange()
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])
  return matches
}

export const MOBILE_QUERY = '(max-width: 768px)'
export const useIsMobile = () => useMediaQuery(MOBILE_QUERY)
// Écran tactile sans survol : pas de boutons au survol, Entrée = retour à la ligne
export const useIsTouch = () => useMediaQuery('(hover: none) and (pointer: coarse)')
