import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { getAuthConfig } from '../lib/authConfig'
import { createApi } from '../api/client'
import GoogleButton from './GoogleButton'
import LegalLinks from './LegalLinks'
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
  const [emailEnabled, setEmailEnabled] = useState(false)
  const [forgot, setForgot] = useState(false) // écran « Mot de passe oublié »
  const [sent, setSent] = useState(false)
  useEffect(() => { getAuthConfig().then((c) => setEmailEnabled(!!c.emailEnabled)) }, [])

  const submitForgot = async (e) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    setBusy(true)
    try {
      await publicApi.post('/auth/forgot', { email })
      setSent(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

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

  if (forgot) {
    return (
      <div className="auth-page">
        <form className="auth-card glass-thick" onSubmit={submitForgot}>
          <div className="auth-logo"><MessageCircle size={30} /></div>
          <h1>Mot de passe oublié</h1>
          {sent ? (
            <p className="muted">Si un compte existe avec cette adresse, un mail vient de partir. Le lien est valable 30 minutes. Pense à regarder dans les spams.</p>
          ) : (
            <>
              <p className="muted">Indique l'email de ton compte : on t'envoie un lien pour choisir un nouveau mot de passe.</p>
              <input type="email" placeholder="Email" autoComplete="email" value={email}
                     onChange={(e) => setEmail(e.target.value)} required autoFocus />
              {error && <p className="error-text">{error}</p>}
              <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'Envoyer le lien'}</button>
            </>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => { setForgot(false); setSent(false); setError(null) }}>
            Retour à la connexion
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="auth-page">
      <form className="auth-card glass-thick" onSubmit={submit}>
        <div className="auth-logo"><MessageCircle size={30} /></div>
        <h1>Koroba-Chat</h1>
        <p className="muted">{isRegister ? 'Crée ton compte' : 'Content de te revoir'}</p>

        {isRegister && (
          <input placeholder="Pseudo" autoComplete="username" value={username} maxLength={15}
                 onChange={(e) => setUsername(e.target.value)} required />
        )}
        <input type="email" placeholder="Email" autoComplete={isRegister ? 'email' : 'username'} value={email}
               onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Mot de passe" value={password}
               autoComplete={isRegister ? 'new-password' : 'current-password'}
               onChange={(e) => setPassword(e.target.value)} required />

        {!isRegister && emailEnabled && (
          <button type="button" className="auth-forgot" onClick={() => { setForgot(true); setError(null) }}>Mot de passe oublié ?</button>
        )}

        {error && <p className="error-text">{error}</p>}

        <button className="btn btn-primary" disabled={busy}>
          {busy ? '…' : isRegister ? "S'inscrire" : 'Se connecter'}
        </button>
        <GoogleButton onSuccess={onSuccess} onError={setError} />
        <button type="button" className="btn btn-ghost" onClick={onSwitch}>
          {isRegister ? 'Déjà un compte ? Se connecter' : "Pas de compte ? S'inscrire"}
        </button>
        <LegalLinks />
      </form>
    </div>
  )
}
