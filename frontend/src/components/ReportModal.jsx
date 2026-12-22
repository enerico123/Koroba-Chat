import { useState } from 'react'
import Modal from './Modal'
import { useApp } from '../state/AppContext'

const REASONS = [
  ['spam', 'Spam ou publicité'],
  ['harcelement', 'Harcèlement, insultes ou menaces'],
  ['inapproprie', 'Contenu choquant ou inapproprié'],
  ['autre', 'Autre']
]

// Signaler un message : le motif et une copie du message sont transmis à l'administrateur
export default function ReportModal({ message, onClose }) {
  const { api } = useApp()
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!reason || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.post('/reports', { messageId: message.id, reason, details })
      setDone(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Signaler ce message" onClose={onClose} width={400}>
      {done ? (
        <>
          <p>Merci, le signalement a été envoyé. Il sera examiné. Tu peux aussi bloquer {message.username} pour ne plus voir ses messages.</p>
          <div className="modal-row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" onClick={onClose}>OK</button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} className="report-form">
          <p className="muted small">Message de {message.username}. Il ne sera pas prévenu.</p>
          {REASONS.map(([value, label]) => (
            <label key={value} className="report-reason">
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} />
              <span>{label}</span>
            </label>
          ))}
          <textarea rows={2} maxLength={500} placeholder="Précision (facultatif)" value={details} onChange={(e) => setDetails(e.target.value)} />
          {error && <p className="error-text">{error}</p>}
          <div className="modal-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose}>Annuler</button>
            <button className="btn btn-primary" disabled={!reason || busy}>Envoyer le signalement</button>
          </div>
        </form>
      )}
    </Modal>
  )
}
