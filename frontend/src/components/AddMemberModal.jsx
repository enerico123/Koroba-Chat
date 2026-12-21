import { useState } from 'react'
import { useApp } from '../state/AppContext'
import Modal from './Modal'
import Avatar from './Avatar'

// Ajout d'un membre à un groupe, par pseudo exact.
export default function AddMemberModal({ conversationId, onClose }) {
  const { api } = useApp()
  const [pseudo, setPseudo] = useState('')
  const [found, setFound] = useState(null)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const search = async (e) => {
    e.preventDefault()
    if (!pseudo.trim()) return
    setError(null)
    try {
      const data = await api.get(`/users?search=${encodeURIComponent(pseudo.trim())}`)
      setFound(data && data.id ? data : null)
      setSearched(true)
    } catch (err) {
      setError(err.message)
    }
  }

  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post(`/conversations/${conversationId}/members`, { userId: found.id })
      onClose()
    } catch (err) {
      setError(err.message) // ex : "Déjà membre du groupe"
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Ajouter un membre" onClose={onClose}>
      <form className="modal-row" onSubmit={search}>
        <input autoFocus placeholder="Pseudo exact…" value={pseudo}
               onChange={(e) => { setPseudo(e.target.value); setSearched(false); setFound(null); setError(null) }} />
        <button className="btn" disabled={!pseudo.trim()}>Chercher</button>
      </form>

      {found && (
        <div className="modal-row" style={{ alignItems: 'center' }}>
          <Avatar name={found.username} size={36} />
          <strong style={{ flex: 1 }}>{found.username}</strong>
          <button className="btn btn-primary" onClick={add} disabled={busy}>Ajouter</button>
        </div>
      )}
      {searched && !found && <p className="muted">Aucun utilisateur avec ce pseudo.</p>}
      {error && <p className="error-text">{error}</p>}
    </Modal>
  )
}
