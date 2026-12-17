import { useState, useEffect } from 'react'
import { io } from 'socket.io-client'
import Login from './components/Login'
import Register from './components/Register'
import Chat from './components/Chat'
import Sidebar from './components/Sidebar'
import './App.css'

function App() {
  const [token, setToken] = useState(localStorage.getItem('token'))
  const [userId, setUserId] = useState(localStorage.getItem('userId'))
  const [conversation, setConversation] = useState(null)
  const [isRegister, setIsRegister] = useState(false)
  const [username, setUsername] = useState(null)
  const [socket, setSocket] = useState(null)

  const deconnexion = () => {
    setToken(null)
    setUserId(null)
    setUsername(null)
    setConversation(null)
    localStorage.removeItem('token')
    localStorage.removeItem('userId')
  }

  // Fetch qui déconnecte automatiquement si 401
  const fetchAvecAuth = async (url, options = {}) => {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        'Authorization': `Bearer ${token}`
      }
    })

    if (response.status === 401) {
      deconnexion()  // ← renvoie au login automatiquement
      return null
    }

    return response
  }

  // UNE seule connexion WebSocket pour toute l'app (partagée par Sidebar et Chat).
  // Adresse relative : passe par le proxy Vite, donc marche aussi depuis un autre appareil.
  useEffect(() => {
    if (!token) return

    const s = io({ auth: { token } })
    s.on('connect_error', (err) => {
      if (err.message === 'Token invalide') deconnexion()
    })
    setSocket(s)

    return () => {
      s.disconnect()
      setSocket(null)
    }
  }, [token])

  useEffect(() => {
    if (!token || !userId) return

    const chargerUsername = async () => {
      const response = await fetchAvecAuth(`/api/users/${userId}`)
      if (!response || !response.ok) return
      const data = await response.json()
      setUsername(data.username)
    }
    chargerUsername()
  }, [userId])

  if (!token) {
    if(isRegister){
      return <Register onRegister={(token, userId) => {
      setToken(token)
      setUserId(userId)
      localStorage.setItem('token', token)
      localStorage.setItem('userId', userId)
    }}
    onSwitch={() => setIsRegister(false)} />}

    else {
      return <Login onLogin={(token, userId) => {
      setToken(token)
      setUserId(userId)
      localStorage.setItem('token', token)
      localStorage.setItem('userId', userId)
    }}
    onSwitch={() => setIsRegister(true)}  />}
  }

  return (
    <div className="app-container">
      <div className='sidebar'>
        <Sidebar
        fetchAvecAuth={fetchAvecAuth}
        socket={socket}
        username={username}
        onSelectConversation={(conv) => setConversation(conv)}
        onDeconnexion={deconnexion}/>
      </div>

      <div className='chat'>
        <Chat
        fetchAvecAuth={fetchAvecAuth}
        socket={socket}
        userId={userId}
        conversationId={conversation?.id}
        nomConversation={conversation?.name}/>
      </div>
    </div>
  )

}

export default App
