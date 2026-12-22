// Thème d'affichage : 'auto' (suit l'appareil) | 'light' | 'dark'. Mémorisé sur cet appareil.
const KEY = 'koroba.theme'
const META_COLORS = { dark: '#0d0f14', light: '#eef1f6' }

export const getThemePref = () => {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'auto'
}

const resolved = (pref) =>
  pref === 'auto' ? (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : pref

// Pose le thème sur <html> et la couleur de la barre du navigateur
export const applyTheme = (pref = getThemePref()) => {
  document.documentElement.dataset.theme = pref
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLORS[resolved(pref)])
}

export const setThemePref = (pref) => {
  if (pref === 'auto') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, pref)
  applyTheme(pref)
}

// À appeler une fois au démarrage : applique le thème et suit les changements de l'appareil en mode auto
export const initTheme = () => {
  applyTheme()
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    if (getThemePref() === 'auto') applyTheme('auto')
  })
}
