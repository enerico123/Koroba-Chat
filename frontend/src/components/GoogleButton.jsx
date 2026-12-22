import { useEffect, useRef, useState } from 'react'
import { createApi } from '../api/client'
import { isStandalone } from '../lib/push'

const api = createApi()
const SCRIPT = 'https://accounts.google.com/gsi/client'

const loadScript = () => new Promise((resolve, reject) => {
  if (window.google?.accounts?.id) return resolve()
  const existing = document.querySelector(`script[src="${SCRIPT}"]`)
  const s = existing || Object.assign(document.createElement('script'), { src: SCRIPT, async: true })
  s.addEventListener('load', resolve)
  s.addEventListener('error', () => reject(new Error('Google indisponible')))
  if (!existing) document.head.appendChild(s)
})

// Bouton « Continuer avec Google » (affiché seulement si le serveur a un GOOGLE_CLIENT_ID).
// Appli installée (iPhone) : mode redirection, plus fiable que les popups. Sinon : popup.
export default function GoogleButton({ onSuccess, onError }) {
  const box = useRef(null)
  const [clientId, setClientId] = useState(null)
  const cb = useRef({ onSuccess, onError })
  cb.current = { onSuccess, onError }

  useEffect(() => {
    api.get('/auth/config').then((c) => setClientId(c.googleClientId || null)).catch(() => {})
  }, [])

  useEffect(() => {
    if (!clientId) return
    let cancelled = false
    loadScript().then(() => {
      if (cancelled || !box.current) return
      const redirect = isStandalone()
      window.google.accounts.id.initialize({
        client_id: clientId,
        ...(redirect
          ? { ux_mode: 'redirect', login_uri: `${window.location.origin}/api/auth/google/redirect` }
          : {
              callback: async ({ credential }) => {
                try {
                  const data = await api.post('/auth/google', { credential })
                  cb.current.onSuccess(data.token, data.userId)
                } catch (err) {
                  cb.current.onError(err.message)
                }
              }
            })
      })
      window.google.accounts.id.renderButton(box.current, {
        theme: document.documentElement.dataset.theme === 'light' ? 'outline' : 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', locale: 'fr', width: 280
      })
    }).catch(() => {})
    return () => { cancelled = true }
  }, [clientId])

  if (!clientId) return null
  return (
    <>
      <div className="auth-or"><span>ou</span></div>
      <div className="google-btn" ref={box} />
    </>
  )
}
