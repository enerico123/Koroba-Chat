import { useCallback, useState } from 'react'
import AuthForm from './components/AuthForm'
import Sidebar from './components/Sidebar'
import Chat from './components/Chat'
import { AppProvider, useApp } from './state/AppContext'
import { useViewportHeight } from './hooks/useViewportHeight'
import { clearSession, readSession, saveSession } from './lib/session'
import './App.css'

// Écran principal : sur mobile on montre soit la liste, soit la discussion (classe has-chat)
function Shell() {
  const { activeId } = useApp()
  return (
    <div className={`app-layout ${activeId ? 'has-chat' : ''}`}>
      <Sidebar />
      <Chat />
    </div>
  )
}

function App() {
  useViewportHeight()
  const [session, setSession] = useState(readSession)
  const [mode, setMode] = useState('login')

  const login = (token, userId) => {
    saveSession(token, userId)
    setSession({ token, userId: Number(userId) })
  }

  const logout = useCallback(() => {
    clearSession()
    setSession(null)
  }, [])

  if (!session) {
    return (
      <AuthForm key={mode} mode={mode} onSuccess={login}
                onSwitch={() => setMode(mode === 'login' ? 'register' : 'login')} />
    )
  }

  return (
    <AppProvider session={session} onLogout={logout}>
      <Shell />
    </AppProvider>
  )
}

export default App
