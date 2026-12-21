import { useState } from 'react'
import Modal from './Modal'

// Confirmation dans l'application (pas de boîte de dialogue du navigateur : elles bloquent la page
// et se comportent mal dans une app mobile).
export default function ConfirmModal({ title, message, confirmLabel = 'Confirmer', danger = false, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={title} onClose={onClose} width={380}>
      <p>{message}</p>
      {error && <p className="error-text">{error}</p>}
      <div className="modal-row" style={{ justifyContent: 'flex-end' }}>
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Annuler</button>
        <button className={`btn ${danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={confirm} disabled={busy}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}
