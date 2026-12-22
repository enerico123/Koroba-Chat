import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { formatListTime } from '../lib/format'
import './SearchPanel.css'

// Surligne les occurrences de la recherche dans un extrait (sans HTML injecté)
const highlight = (text, query) => {
  const lower = text.toLowerCase()
  const q = query.toLowerCase()
  const parts = []
  let from = 0
  for (let i = lower.indexOf(q); i !== -1; i = lower.indexOf(q, from)) {
    if (i > from) parts.push(text.slice(from, i))
    parts.push(<mark key={i}>{text.slice(i, i + q.length)}</mark>)
    from = i + q.length
  }
  parts.push(text.slice(from))
  return parts
}

// Recherche dans les messages : de la conversation ouverte, ou de toutes les conversations.
export default function SearchPanel({ conversation, onClose }) {
  const { api, openMessage } = useApp()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState('current') // 'current' | 'all'
  const [results, setResults] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [state, setState] = useState('idle') // idle | loading | done | error
  const [error, setError] = useState(null)
  const request = useRef(0)
  const inputRef = useRef(null)

  useEffect(() => { inputRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (before = null) => {
    const q = query.trim()
    const id = ++request.current
    setState('loading')
    setError(null)
    try {
      const scopeParam = scope === 'current' ? `&conversationId=${conversation.id}` : ''
      const beforeParam = before ? `&before=${before}` : ''
      const data = await api.get(`/search?q=${encodeURIComponent(q)}${scopeParam}${beforeParam}`)
      if (id !== request.current) return
      setResults(prev => (before ? [...prev, ...data.results] : data.results))
      setHasMore(data.has_more)
      setState('done')
    } catch (err) {
      if (id !== request.current) return
      setError(err.message)
      setState('error')
    }
  }

  // Recherche automatique 300 ms après la dernière frappe
  useEffect(() => {
    if (query.trim().length < 2) {
      request.current++
      setResults([])
      setState('idle')
      return
    }
    const timer = setTimeout(() => run(), 300)
    return () => clearTimeout(timer)
  }, [query, scope, conversation.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (result) => {
    openMessage(result.conversationId, result.id)
    if (window.matchMedia('(max-width: 768px)').matches) onClose() // sur mobile le panneau couvre l'écran
  }

  return (
    <aside className="search-panel glass-thick">
      <div className="search-head">
        <div className="search-input">
          <Search size={16} />
          <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher dans les messages" />
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Fermer la recherche"><X size={18} /></button>
      </div>

      <div className="tabs search-scope">
        <button className={scope === 'current' ? 'active' : ''} onClick={() => setScope('current')}>Cette discussion</button>
        <button className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>Toutes</button>
      </div>

      <div className="search-results">
        {state === 'idle' && <p className="muted search-note">Tape au moins 2 caractères.</p>}
        {state === 'loading' && results.length === 0 && <p className="muted search-note">Recherche…</p>}
        {state === 'error' && <p className="error-text search-note">{error}</p>}
        {state === 'done' && results.length === 0 && <p className="muted search-note">Aucun message trouvé.</p>}

        {results.map(r => (
          <button key={r.id} className="search-result" onClick={() => open(r)}>
            <span className="search-meta">
              <strong>{scope === 'all' ? r.conversation_title : r.username}</strong>
              <span className="muted">{formatListTime(r.created_at)}</span>
            </span>
            <span className="search-snippet">
              {scope === 'all' && <span className="muted">{r.username} : </span>}
              {highlight(r.content, query.trim())}
            </span>
          </button>
        ))}
        {hasMore && state !== 'loading' && (
          <button className="btn btn-ghost search-more" onClick={() => run(results[results.length - 1].id)}>Plus de résultats</button>
        )}
      </div>
    </aside>
  )
}
