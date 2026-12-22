import { useEffect, useState } from 'react'
import { Mail, X } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { getAuthConfig } from '../lib/authConfig'
import './VerifyEmailBanner.css'

// Rappel pour les comptes dont l'email n'est pas confirmé (seulement si le serveur sait envoyer des mails)
export default function VerifyEmailBanner() {
  const { api, me } = useApp()
  const [show, setShow] = useState(false)
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    Promise.all([getAuthConfig(), api.get(`/users/${me.id}`)])
      .then(([config, profile]) => { if (alive) setShow(!!config.emailEnabled && !profile.email_verified) })
      .catch(() => {})
    const confirmed = () => setShow(false) // le lien du mail vient d'être ouvert dans cette appli
    window.addEventListener('koroba:email-verified', confirmed)
    return () => { alive = false; window.removeEventListener('koroba:email-verified', confirmed) }
  }, [api, me.id])

  if (!show) return null

  const resend = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const r = await api.post('/auth/resend-verification')
      if (r.already) return setShow(false)
      setMessage('Mail envoyé : regarde ta boîte de réception (et les spams).')
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="verify-banner" role="status">
      <Mail size={18} className="verify-icon" />
      <div className="verify-text">
        <strong>Confirme ton adresse email</strong>
        <span>{message || 'Un mail t\'a été envoyé. Il sert aussi à récupérer ton compte si tu oublies ton mot de passe.'}</span>
      </div>
      <button className="btn" onClick={resend} disabled={busy}>Renvoyer</button>
      <button className="icon-btn" onClick={() => setShow(false)} aria-label="Masquer"><X size={16} /></button>
    </div>
  )
}
