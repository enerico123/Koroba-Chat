import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { createApi } from '../api/client'
import './Auth.css'

const publicApi = createApi()

// Choisir un nouveau mot de passe depuis le lien reçu par mail
export default function ResetForm({ token, onDone, onCancel }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (busy) return
    if (password.length < 6) return setError('6 caractères minimum')
    if (password !== confirm) return setError('Les deux mots de passe ne sont pas identiques')
    setError(null)
    setBusy(true)
    try {
      await publicApi.post('/auth/reset', { token, password })
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <form className="auth-card glass-thick" onSubmit={submit}>
        <div className="auth-logo"><KeyRound size={28} /></div>
        <h1>Nouveau mot de passe</h1>
        <p className="muted">Choisis un mot de passe d'au moins 6 caractères. Tes autres appareils seront déconnectés.</p>
        <input type="password" placeholder="Nouveau mot de passe" autoComplete="new-password" value={password}
               onChange={(e) => setPassword(e.target.value)} required autoFocus />
        <input type="password" placeholder="Confirme le mot de passe" autoComplete="new-password" value={confirm}
               onChange={(e) => setConfirm(e.target.value)} required />
        {error && <p className="error-text">{error}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? '…' : 'Changer le mot de passe'}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Annuler</button>
      </form>
    </div>
  )
}
