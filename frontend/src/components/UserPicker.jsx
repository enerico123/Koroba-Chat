import { useEffect, useRef, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { useApp } from '../state/AppContext'
import Avatar from './Avatar'
import './UserPicker.css'

const MIN_LETTERS = 3

// Choisir des personnes : ses contacts (gens avec qui on partage déjà une conversation),
// ou n'importe qui en tapant au moins 3 lettres de son pseudo (les suggestions s'affichent au fur et à mesure).
export default function UserPicker({ onPick, excludeIds = [], selectedIds = [] }) {
  const { api } = useApp()
  const [contacts, setContacts] = useState([])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searched, setSearched] = useState(false) // true quand `results` correspond bien à la saisie
  const [error, setError] = useState(null)
  const seq = useRef(0)

  useEffect(() => {
    api.get('/users/contacts').then((rows) => Array.isArray(rows) && setContacts(rows)).catch(() => {})
  }, [api])

  // Recherche automatique 250 ms après la dernière frappe ; une réponse tardive d'une ancienne saisie est ignorée
  useEffect(() => {
    const q = query.trim()
    setSearched(false)
    setError(null)
    if (q.length < MIN_LETTERS) { setResults([]); return }
    const id = ++seq.current
    const timer = setTimeout(async () => {
      try {
        const rows = await api.get(`/users/search?q=${encodeURIComponent(q)}`)
        if (id !== seq.current) return
        setResults(Array.isArray(rows) ? rows : [])
        setSearched(true)
      } catch (err) {
        if (id === seq.current) setError(err.message)
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [api, query])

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

  const typing = query.trim().length > 0
  const suggestions = results.filter(u => !excluded.has(u.id))
  const list = contacts.filter(c => !excluded.has(c.id))

  return (
    <div className="picker">
      <div className="picker-search">
        <Search size={16} />
        <input placeholder="Chercher un pseudo (3 lettres min.)" value={query} autoComplete="off" autoCapitalize="off"
               autoCorrect="off" spellCheck={false} enterKeyHint="search" onChange={(e) => setQuery(e.target.value)}
               onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />
      </div>
      {error && <p className="error-text">{error}</p>}
      {typing && query.trim().length < MIN_LETTERS && <p className="muted picker-hint">Tape au moins {MIN_LETTERS} lettres.</p>}
      {searched && suggestions.length === 0 && (
        <p className="muted picker-hint">{results.length > 0 ? 'Déjà dans cette conversation.' : 'Aucun utilisateur trouvé.'}</p>
      )}
      {suggestions.length > 0 && <div className="picker-list">{suggestions.map(row)}</div>}

      {!typing && list.length > 0 && (
        <>
          <p className="picker-title muted">Tes contacts</p>
          <div className="picker-list">{list.map(row)}</div>
        </>
      )}
    </div>
  )
}
