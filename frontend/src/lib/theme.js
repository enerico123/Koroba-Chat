// Thème d'affichage : 'auto' (suit l'appareil) | 'light' | 'dark'. Mémorisé sur cet appareil.
const KEY = 'koroba.theme'
const META_COLORS = { dark: '#0a0e19', light: '#e9eff9' }
const lightQuery = window.matchMedia?.('(prefers-color-scheme: light)')

export const getThemePref = () => {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'auto'
}

const resolve = (pref) => (pref === 'auto' ? (lightQuery?.matches ? 'light' : 'dark') : pref)

// Pose le thème résolu sur <html> et la couleur de la barre du navigateur
export const applyTheme = (pref = getThemePref()) => {
  const theme = resolve(pref)
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[theme])
}

export const setThemePref = (pref) => {
  if (pref === 'auto') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, pref)
  applyTheme(pref)
}

// À appeler une fois au démarrage : applique le thème et suit les changements de l'appareil en mode auto
export const initTheme = () => {
  applyTheme()
  lightQuery?.addEventListener?.('change', () => { if (getThemePref() === 'auto') applyTheme() })
}
