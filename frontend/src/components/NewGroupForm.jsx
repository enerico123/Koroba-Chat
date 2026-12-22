import { useState } from 'react'
import { Plus } from 'lucide-react'

// Création d'un groupe depuis la sidebar.
export default function NewGroupForm({ onCreate }) {
  const [name, setName] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await onCreate(name.trim())
      setName('')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="new-group" onSubmit={submit}>
      <input placeholder="Nouveau groupe…" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      <button className="icon-btn" disabled={!name.trim() || busy} aria-label="Créer le groupe"><Plus size={20} /></button>
      {error && <p className="error-text">{error}</p>}
    </form>
  )
}
