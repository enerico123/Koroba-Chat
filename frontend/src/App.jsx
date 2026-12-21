import { useCallback, useState } from 'react'
import AuthForm from './components/AuthForm'
import Sidebar from './components/Sidebar'
import Chat from './components/Chat'
import { AppProvider } from './state/AppContext'
import { clearSession, readSession, saveSession } from './lib/session'
import './App.css'

function App() {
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
      <div className="app-layout">
        <Sidebar />
        <Chat />
      </div>
    </AppProvider>
  )
}

export default App
