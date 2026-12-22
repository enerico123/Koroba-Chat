import { useCallback, useState } from 'react'
import AuthForm from './components/AuthForm'
import Sidebar from './components/Sidebar'
import Chat from './components/Chat'
import { AppProvider, useApp } from './state/AppContext'
import { useViewportHeight } from './hooks/useViewportHeight'
import ConnectionBanner from './components/ConnectionBanner'
import { clearSession, consumeGoogleReturn, readSession, saveSession } from './lib/session'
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

  if (!session) {
    return (
      <AuthForm key={mode} mode={mode} onSuccess={login} initialError={googleReturn?.error || null}
                onSwitch={() => setMode(mode === 'login' ? 'register' : 'login')} />
    )
  }

  return (
    <AppProvider session={session} onLogout={logout} onToken={refreshToken}>
      <Shell />
    </AppProvider>
  )
}

export default App
