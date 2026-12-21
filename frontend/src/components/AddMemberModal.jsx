import { useState } from 'react'
import { useApp } from '../state/AppContext'
import Modal from './Modal'
import UserPicker from './UserPicker'

// Ajout d'un membre à un groupe : on clique sur un contact ou on cherche un pseudo exact.
export default function AddMemberModal({ conversation, onClose }) {
  const { api } = useApp()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const add = async (user) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await api.post(`/conversations/${conversation.id}/members`, { userId: user.id })
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Ajouter un membre" onClose={onClose}>
      <UserPicker onPick={add} excludeIds={conversation.member_ids} />
      {error && <p className="error-text">{error}</p>}
    </Modal>
  )
}
