import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { createApi } from '../api/client'
import GoogleButton from './GoogleButton'
import './Auth.css'

const publicApi = createApi() // pas de token : on n'est pas encore connecté

// Formulaire commun à la connexion et à l'inscription.
export default function AuthForm({ mode, onSuccess, onSwitch, initialError = null }) {
  const isRegister = mode === 'register'
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      const body = isRegister ? { username, email, password } : { email, password }
      const data = await publicApi.post(isRegister ? '/auth/register' : '/auth/login', body)
      onSuccess(data.token, data.userId)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-logo"><MessageCircle size={30} /></div>
        <h1>Koroba Chat</h1>
        <p className="muted">{isRegister ? 'Crée ton compte' : 'Content de te revoir'}</p>

        {isRegister && (
          <input placeholder="Pseudo" autoComplete="username" value={username} maxLength={30}
                 onChange={(e) => setUsername(e.target.value)} required />
        )}
        <input type="email" placeholder="Email" autoComplete={isRegister ? 'email' : 'username'} value={email}
               onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Mot de passe" value={password}
               autoComplete={isRegister ? 'new-password' : 'current-password'}
               onChange={(e) => setPassword(e.target.value)} required />

        {error && <p className="error-text">{error}</p>}

        <button className="btn btn-primary" disabled={busy}>
          {busy ? '…' : isRegister ? "S'inscrire" : 'Se connecter'}
        </button>
        <GoogleButton onSuccess={onSuccess} onError={setError} />
        <button type="button" className="btn btn-ghost" onClick={onSwitch}>
          {isRegister ? 'Déjà un compte ? Se connecter' : "Pas de compte ? S'inscrire"}
        </button>
      </form>
    </div>
  )
}
