import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, ImageOff, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useApp } from '../state/AppContext'
import { createBlobCache } from '../lib/blobUrl'
import { useExit } from '../hooks/useExit'
import './Photo.css'

// Les photos demandent la connexion : on les télécharge avec le jeton, puis on les garde (une par photo).
const cache = createBlobCache()
const loadPhoto = (api, id) => cache.load(id, () => api.blob(`/attachments/${id}`))
const initial = (id, available) => {
  if (!available) return { status: 'gone', url: null }
  const url = cache.peek(id)
  return { status: url ? 'ok' : 'loading', url }
}

// status : 'loading' | 'ok' | 'gone' (supprimée du serveur : quota ou message supprimé) | 'error' (réseau : on peut réessayer)
const usePhoto = (id, available) => {
  const { api } = useApp()
  const [state, setState] = useState(() => initial(id, available))
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const now = initial(id, available)
    setState(now)
    if (now.status !== 'loading') return
    let alive = true
    loadPhoto(api, id)
      .then((url) => alive && setState({ status: 'ok', url }))
      .catch((err) => alive && setState({ status: err.status === 410 || err.status === 404 ? 'gone' : 'error', url: null }))
    return () => { alive = false }
  }, [api, id, available, attempt])

  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) }
}

// Photo plein écran : clic ou Échap pour fermer, bouton pour l'enregistrer
function Lightbox({ url, onClose }) {
  const ref = useRef(null)
  useExit(ref)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="lightbox" ref={ref} role="dialog" aria-label="Photo" onClick={onClose}>
      <div className="lightbox-bar" onDoubleClick={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <a className="icon-btn" href={url} download="photo.jpg" aria-label="Enregistrer la photo" title="Enregistrer"><Download size={22} /></a>
        <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={24} /></button>
      </div>
      <img src={url} alt="Photo" draggable={false} onClick={(e) => e.stopPropagation()} />
    </div>,
    document.body
  )
}

// Photo d'un message. Un clic ouvre le plein écran ; un double clic / double appui reste « ❤️ » (le clic remonte à la bulle).
export default function Photo({ attachment }) {
  const { id, width, height, available } = attachment
  const { status, url, retry } = usePhoto(id, available)
  const [open, setOpen] = useState(false)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  const ratio = width && height ? Math.min(Math.max(width / height, 0.6), 1.8) : 4 / 3
  const onClick = () => {
    if (status !== 'ok') return
    if (timer.current) { clearTimeout(timer.current); timer.current = null; return } // 2ᵉ clic : c'est un double clic
    timer.current = setTimeout(() => { timer.current = null; setOpen(true) }, 300)
  }

  if (status === 'gone') {
    return <div className="photo photo-gone" style={{ aspectRatio: ratio }}><ImageOff size={22} /><span>Photo indisponible</span></div>
  }
  if (status === 'error') {
    return (
      <div className="photo photo-gone" style={{ aspectRatio: ratio }}>
        <ImageOff size={22} /><span>Photo non chargée</span>
        <button className="photo-retry" onClick={retry}>Réessayer</button>
      </div>
    )
  }
  return (
    <>
      <div className={`photo ${status === 'loading' ? 'photo-loading' : ''}`} style={{ aspectRatio: ratio }} onClick={onClick}>
        {url && <img src={url} alt="Photo" draggable={false} />}
      </div>
      {open && <Lightbox url={url} onClose={() => setOpen(false)} />}
    </>
  )
}
