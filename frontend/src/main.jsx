import React from 'react'
import ReactDOM from 'react-dom/client'
import './styles/theme.css'
import './styles/base.css'
import App from './App'
import './styles/mobile.css'
import { initTheme } from './lib/theme'

initTheme()

// Pas de zoom au pincement ni au double appui (l'appli est déjà adaptée à chaque taille d'écran).
// Safari iOS ignore user-scalable=no : il faut aussi bloquer ses événements de geste.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault())
}
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault() }, { passive: false })

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// Installation sur l'écran d'accueil + lancement hors ligne (production uniquement)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
