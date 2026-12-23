import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { searchGifs } from '../lib/giphy'
import { useIsTouch } from '../hooks/useMediaQuery'
import Modal from './Modal'
import './GifPicker.css'

const COLUMNS = 2
const SKELETON = [1.3, 0.8, 1, 1.5, 0.9, 1.2]

// Range les GIFs en colonnes, toujours dans la plus courte : l'ordre de Giphy est respecté et rien ne bouge quand la suite arrive
const toColumns = (items) => {
  const columns = Array.from({ length: COLUMNS }, () => ({ height: 0, items: [] }))
  items.forEach((item) => {
    const column = columns.reduce((a, b) => (b.height < a.height ? b : a))
    column.items.push(item)
    column.height += item.gif.height / item.gif.width
  })
  return columns
}

// Choix d'un GIF : tendances à l'ouverture, recherche en tapant, suite chargée en défilant. Un appui envoie.
export default function GifPicker({ apiKey, onPick, onClose }) {
  const touch = useIsTouch()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [state, setState] = useState({ items: [], next: null, status: 'loading', error: null }) // status : loading | more | ready | error
  const scroller = useRef(null)
  const end = useRef(null)
  const request = useRef(null)

  // On attend une petite pause dans la frappe : le nombre de recherches est limité par Giphy
  useEffect(() => {
    const q = text.trim()
    const t = setTimeout(() => setQuery(q.length >= 2 ? q : ''), q ? 450 : 0)
    return () => clearTimeout(t)
  }, [text])

  const load = useCallback(async (offset) => {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setState((s) => (offset ? { ...s, status: 'more', error: null } : { items: [], next: null, status: 'loading', error: null }))
    try {
      const page = await searchGifs(apiKey, query, offset, controller.signal)
      if (controller.signal.aborted) return
      setState((s) => {
        const known = new Set(offset ? s.items.map(i => i.gif.id) : [])
        const fresh = page.items.filter(i => !known.has(i.gif.id) && known.add(i.gif.id))
        return { items: offset ? [...s.items, ...fresh] : fresh, next: page.next, status: 'ready', error: null }
      })
    } catch (err) {
      if (!controller.signal.aborted) setState((s) => ({ ...s, next: offset || null, status: 'error', error: err.message }))
    }
  }, [apiKey, query])

  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
    load(0)
    return () => request.current?.abort()
  }, [load])

  const { items, next, status, error } = state
  useEffect(() => {
    if (status !== 'ready' || !next) return
    const observer = new IntersectionObserver(([e]) => e.isIntersecting && load(next), { root: scroller.current, rootMargin: '400px' })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [status, next, load])

  const columns = useMemo(() => toColumns(items), [items])

  return (
    <Modal title="GIF" width={480} onClose={onClose}>
      <div className="gif-search">
        <Search size={18} aria-hidden="true" />
        <input type="text" inputMode="search" enterKeyHint="search" value={text} maxLength={50} autoFocus={!touch} placeholder="Rechercher sur GIPHY"
               aria-label="Rechercher un GIF" autoComplete="off" autoCorrect="off" onChange={(e) => setText(e.target.value)}
               onKeyDown={(e) => { if (e.key === 'Enter') { setQuery(text.trim()); e.currentTarget.blur() } }} />
        {text && <button className="icon-btn" type="button" onClick={() => setText('')} aria-label="Effacer la recherche"><X size={16} /></button>}
      </div>

      <div className="gif-scroll" ref={scroller} aria-busy={status === 'loading'}>
        {status === 'loading' ? (
          <div className="gif-grid skeleton" aria-hidden="true">
            {[0, 1].map(c => (
              <div key={c}>{SKELETON.filter((_, i) => i % 2 === c).map((r, i) => <i key={i} style={{ aspectRatio: r }} />)}</div>
            ))}
          </div>
        ) : (
          <div className="gif-grid">
            {columns.map((column, c) => (
              <div key={c}>
                {column.items.map(({ gif, title, preview }) => (
                  <button key={gif.id} type="button" className="gif-item" style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
                          onClick={() => onPick(gif)} aria-label={`Envoyer : ${title}`}>
                    <img src={preview} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" />
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {status === 'ready' && items.length === 0 && <p className="gif-note muted">Aucun GIF pour « {query} »</p>}
        {status === 'error' && (
          <div className="gif-note" role="alert">
            <p className="muted">{error}</p>
            <button className="btn" type="button" onClick={() => load(items.length ? next : 0)}>Réessayer</button>
          </div>
        )}
        <div ref={end} />
      </div>
      <p className="gif-credit">Powered by <strong>GIPHY</strong></p>
    </Modal>
  )
}
