import { useState } from 'react'
import { X } from 'lucide-react'
import { useApp } from '../state/AppContext'
import Modal from './Modal'
import UserPicker from './UserPicker'
import './NewChatModal.css'

// "Nouvelle discussion" : message privé (1 à 1) ou nouveau groupe.
export default function NewChatModal({ onClose }) {
  const { startDirect, createGroup } = useApp()
  const [tab, setTab] = useState('direct')
  const [name, setName] = useState('')
  const [members, setMembers] = useState([]) // [{ id, username }]
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = async (action) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      onClose()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  const toggleMember = (user) =>
    setMembers(prev => (prev.some(m => m.id === user.id) ? prev.filter(m => m.id !== user.id) : [...prev, user]))

  return (
    <Modal title="Nouvelle discussion" onClose={onClose}>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'direct'} className={tab === 'direct' ? 'active' : ''}
                onClick={() => { setTab('direct'); setError(null) }}>Message privé</button>
        <button role="tab" aria-selected={tab === 'group'} className={tab === 'group' ? 'active' : ''}
                onClick={() => { setTab('group'); setError(null) }}>Nouveau groupe</button>
      </div>

      {tab === 'direct' && (
        <UserPicker onPick={(user) => !busy && run(() => startDirect(user.id))} />
      )}

      {tab === 'group' && (
        <>
          <input placeholder="Nom du groupe" value={name} maxLength={100} autoFocus
                 onChange={(e) => setName(e.target.value)} />
          {members.length > 0 && (
            <div className="chips">
              {members.map(m => (
                <span key={m.id} className="chip">{m.username}
                  <button onClick={() => toggleMember(m)} aria-label={`Retirer ${m.username}`}><X size={13} /></button>
                </span>
              ))}
            </div>
          )}
          <UserPicker onPick={toggleMember} selectedIds={members.map(m => m.id)} />
          <button className="btn btn-primary" disabled={!name.trim() || busy}
                  onClick={() => run(() => createGroup(name.trim(), members.map(m => m.id)))}>
            Créer le groupe{members.length > 0 ? ` (${members.length + 1} membres)` : ''}
          </button>
        </>
      )}

      {error && <p className="error-text">{error}</p>}
    </Modal>
  )
}
