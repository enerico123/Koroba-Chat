import { useCallback, useEffect, useRef, useState } from 'react'
import AuthForm from './components/AuthForm'
import Sidebar from './components/Sidebar'
import Chat from './components/Chat'
import { AppProvider, useApp } from './state/AppContext'
import { useViewportHeight } from './hooks/useViewportHeight'
import ConnectionBanner from './components/ConnectionBanner'
import ResetForm from './components/ResetForm'
import Notice from './components/Notice'
import { createApi } from './api/client'
import { clearSession, consumeEmailLink, consumeGoogleReturn, readSession, saveSession } from './lib/session'
import './App.css'

// Écran principal : sur mobile on montre soit la liste, soit la discussion (classe has-chat)
function Shell() {
  const { activeId } = useApp()
  return (
    <div className={`app-layout ${activeId ? 'has-chat' : ''}`}>
      <Sidebar />
      <Chat />
      <ConnectionBanner />
    </div>
  )
}

function App() {
  useViewportHeight()
  // Retour d'une connexion Google par redirection : la session s'ouvre avant le premier affichage
  const [googleReturn] = useState(consumeGoogleReturn)
  const [session, setSession] = useState(() => {
    if (googleReturn?.token) {
      saveSession(googleReturn.token, googleReturn.userId)
      return { token: googleReturn.token, userId: googleReturn.userId }
    }
    return readSession()
  })
  const [mode, setMode] = useState('login')

  // Lien reçu par mail : nouveau mot de passe (#reset=…) ou confirmation d'email (#verify=…)
  const [emailLink] = useState(consumeEmailLink)
  const [resetToken, setResetToken] = useState(emailLink?.kind === 'reset' ? emailLink.token : null)
  const [notice, setNotice] = useState(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  useEffect(() => { // messages demandés par le reste de l'appli (ex. « Ton compte a été supprimé »)
    const show = (e) => setNotice(e.detail)
    window.addEventListener('koroba:notice', show)
    return () => window.removeEventListener('koroba:notice', show)
  }, [])
  const verifying = useRef(false)
  useEffect(() => {
    if (emailLink?.kind !== 'verify' || verifying.current) return
    verifying.current = true
    createApi().post('/auth/verify', { token: emailLink.token })
      .then(() => {
        setNotice({ type: 'ok', text: 'Adresse email confirmée, merci !' })
        window.dispatchEvent(new Event('koroba:email-verified'))
      })
      .catch((err) => setNotice({ type: 'error', text: err.message }))
  }, [emailLink])

  const login = (token, userId) => {
    saveSession(token, userId)
    setSession({ token, userId: Number(userId) })
  }

  // Nouveau jeton (après un changement de mot de passe) : on le garde sans se déconnecter
  const refreshToken = useCallback((token) => {
    setSession((s) => {
      if (!s) return s
      saveSession(token, s.userId)
      return { ...s, token }
    })
  }, [])

  const logout = useCallback(() => {
    clearSession()
    setSession(null)
  }, [])

  const banner = notice && <Notice notice={notice} onClose={closeNotice} />

  if (resetToken) {
    return (
      <>
        {banner}
        <ResetForm token={resetToken}
                   onCancel={() => setResetToken(null)}
                   onDone={() => {
                     // Toutes les sessions de ce compte ont été coupées par le serveur : on repart de l'écran de connexion
                     clearSession()
                     setSession(null)
                     setResetToken(null)
                     setNotice({ type: 'ok', text: 'Mot de passe changé. Connecte-toi avec le nouveau.' })
                   }} />
      </>
    )
  }

  if (!session) {
    return (
      <>
        {banner}
        <AuthForm key={mode} mode={mode} onSuccess={login} initialError={googleReturn?.error || null}
                  onSwitch={() => setMode(mode === 'login' ? 'register' : 'login')} />
      </>
    )
  }

  return (
    <AppProvider session={session} onLogout={logout} onToken={refreshToken}>
      {banner}
      <Shell />
    </AppProvider>
  )
}

export default App
