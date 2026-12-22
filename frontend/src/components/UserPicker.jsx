import { useEffect, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { useApp } from '../state/AppContext'
import Avatar from './Avatar'
import './UserPicker.css'

// Choisir des personnes : ses contacts (gens avec qui on partage déjà une conversation)
// ou n'importe qui via son pseudo EXACT (on ne liste pas tous les utilisateurs du serveur).
export default function UserPicker({ onPick, excludeIds = [], selectedIds = [] }) {
  const { api } = useApp()
  const [contacts, setContacts] = useState([])
  const [pseudo, setPseudo] = useState('')
  const [found, setFound] = useState(null)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.get('/users/contacts').then((rows) => Array.isArray(rows) && setContacts(rows)).catch(() => {})
  }, [api])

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

  const excluded = new Set(excludeIds)
  const selected = new Set(selectedIds)
  const row = (user) => (
    <button key={user.id} type="button" className={`picker-row ${selected.has(user.id) ? 'selected' : ''}`}
            onClick={() => onPick(user)}>
      <Avatar name={user.username} userId={user.id} version={user.avatar_v} size={34} />
      <span className="picker-name">{user.username}</span>
      {selected.has(user.id) && <Check size={18} />}
    </button>
  )

  const list = contacts.filter(c => !excluded.has(c.id))
  const foundVisible = found && !excluded.has(found.id) && !list.some(c => c.id === found.id)

  return (
    <div className="picker">
      <form className="modal-row" onSubmit={search}>
        <input placeholder="Pseudo exact…" value={pseudo} autoComplete="off"
               onChange={(e) => { setPseudo(e.target.value); setSearched(false); setFound(null); setError(null) }} />
        <button className="btn" disabled={!pseudo.trim()} aria-label="Chercher"><Search size={16} /></button>
      </form>
      {error && <p className="error-text">{error}</p>}
      {searched && !found && <p className="muted">Aucun utilisateur avec ce pseudo.</p>}
      {searched && found && excluded.has(found.id) && <p className="muted">{found.username} est déjà dans cette conversation.</p>}
      {foundVisible && <div className="picker-list">{row(found)}</div>}

      {list.length > 0 && (
        <>
          <p className="picker-title muted">Tes contacts</p>
          <div className="picker-list">{list.map(row)}</div>
        </>
      )}
    </div>
  )
}
