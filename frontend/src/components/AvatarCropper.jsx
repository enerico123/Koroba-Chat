import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import { cropToAvatar, rotateSource } from '../lib/image'
import Modal from './Modal'
import './AvatarCropper.css'

const MAX_ZOOM = 4
const CIRCLE = 0.86 // diamètre du cercle, par rapport au cadre
const clamp = (v, min, max) => Math.min(Math.max(v, min), max)

// Recadrage de la photo de profil : déplacer, zoomer (pincement, molette, curseur, double appui), pivoter.
// view : { zoom, x, y } ; x et y = décalage du centre de l'image, en diamètres de cercle (indépendant de la taille de l'écran).
export default function AvatarCropper({ source: initial, onSave, onClose }) {
  const [source, setSource] = useState(initial)
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const stage = useRef(null)
  const holder = useRef(null)
  const view = useRef({ zoom: 1, x: 0, y: 0 })
  const pointers = useRef(new Map())
  const lastTap = useRef({ t: 0, x: 0, y: 0 })
  const min = Math.min(source.width, source.height)

  // Applique une position, en gardant toujours le cercle entièrement rempli
  const apply = useCallback((next, smooth = false) => {
    const z = clamp(next.zoom, 1, MAX_ZOOM)
    const maxX = ((source.width / min) * z - 1) / 2
    const maxY = ((source.height / min) * z - 1) / 2
    view.current = { zoom: z, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) }
    setZoom(z)
    const el = source
    const d = stage.current.clientWidth * CIRCLE
    el.style.transition = smooth ? 'transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)' : 'none'
    el.style.transform = `translate(-50%, -50%) translate(${view.current.x * d}px, ${view.current.y * d}px) scale(${z})`
  }, [source, min])

  // Point de l'écran → position par rapport au centre du cercle, en diamètres
  const toLocal = (clientX, clientY) => {
    const r = stage.current.getBoundingClientRect()
    const d = r.width * CIRCLE
    return { x: (clientX - r.left - r.width / 2) / d, y: (clientY - r.top - r.height / 2) / d }
  }

  // Zoome en gardant sous le doigt (ou la souris) le même point de la photo
  const zoomAt = useCallback((value, p = { x: 0, y: 0 }, smooth) => {
    const v = view.current
    const z = clamp(value, 1, MAX_ZOOM)
    const k = z / v.zoom
    apply({ zoom: z, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k }, smooth)
  }, [apply])

  // Affiche l'image (déjà dans un canvas) et la recentre ; suit les changements de taille de la fenêtre
  useEffect(() => {
    source.className = 'crop-image'
    source.style.width = `${(source.width / min) * CIRCLE * 100}%`
    holder.current.replaceChildren(source)
    apply({ zoom: 1, x: 0, y: 0 })
    const observer = new ResizeObserver(() => stage.current && apply(view.current))
    observer.observe(stage.current)
    return () => observer.disconnect()
  }, [source, min, apply])

  // Molette / pavé tactile : écouteur non passif, pour ne pas faire défiler la fenêtre
  useEffect(() => {
    const el = stage.current
    const onWheel = (e) => {
      e.preventDefault()
      const delta = clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -100, 100)
      zoomAt(view.current.zoom * Math.exp(-delta * 0.003), toLocal(e.clientX, e.clientY))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  const onDown = (e) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0) || pointers.current.size >= 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { ...toLocal(e.clientX, e.clientY), moved: false, sx: e.clientX, sy: e.clientY })
    if (pointers.current.size === 2) pointers.current.forEach((p) => { p.moved = true }) // un pincement n'est pas un appui
  }
  const onMove = (e) => {
    const p = pointers.current.get(e.pointerId)
    if (!p) return
    const before = [...pointers.current.values()].map(({ x, y }) => ({ x, y }))
    Object.assign(p, toLocal(e.clientX, e.clientY))
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 8) p.moved = true
    const after = [...pointers.current.values()]
    const v = view.current
    if (after.length === 1) return apply({ ...v, x: v.x + after[0].x - before[0].x, y: v.y + after[0].y - before[0].y })
    const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    const gap = ([a, b]) => Math.max(Math.hypot(a.x - b.x, a.y - b.y), 0.01)
    const from = middle(before)
    const to = middle(after)
    const z = clamp(v.zoom * (gap(after) / gap(before)), 1, MAX_ZOOM)
    const k = z / v.zoom
    apply({ zoom: z, x: to.x - (from.x - v.x) * k, y: to.y - (from.y - v.y) * k })
  }
  const onUp = (e) => {
    const p = pointers.current.get(e.pointerId)
    if (!p) return
    pointers.current.delete(e.pointerId)
    if (p.moved || e.type === 'pointercancel') { lastTap.current.t = 0; return }
    // Double appui : zoome à cet endroit, ou revient à la photo entière
    const last = lastTap.current
    const now = performance.now()
    if (now - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
      lastTap.current.t = 0
      zoomAt(view.current.zoom > 1.05 ? 1 : 2, p, true)
    } else lastTap.current = { t: now, x: e.clientX, y: e.clientY }
  }

  const onKeyDown = (e) => {
    const v = view.current
    const step = 0.04
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (moves[e.key]) { e.preventDefault(); apply({ ...v, x: v.x + moves[e.key][0], y: v.y + moves[e.key][1] }) }
    else if (e.key === '+' || e.key === '=') zoomAt(v.zoom + 0.2, undefined, true)
    else if (e.key === '-') zoomAt(v.zoom - 0.2, undefined, true)
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSave(await cropToAvatar(source, view.current))
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title="Recadrer la photo" width={400} onClose={onClose}>
      <div className="crop-stage" ref={stage} tabIndex={0} role="group" aria-label="Photo à recadrer : flèches pour déplacer, plus et moins pour zoomer"
           onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKeyDown}>
        <div ref={holder} />
        <div className="crop-mask" />
      </div>
      <div className="crop-tools">
        <ZoomOut size={18} aria-hidden="true" />
        <input type="range" min="1" max={MAX_ZOOM} step="0.01" value={zoom} aria-label="Zoom" disabled={busy}
               style={{ '--fill': `${((zoom - 1) / (MAX_ZOOM - 1)) * 100}%` }} onChange={(e) => zoomAt(Number(e.target.value))} />
        <ZoomIn size={18} aria-hidden="true" />
        <button type="button" className="icon-btn crop-rotate" onClick={() => setSource(rotateSource(source))} disabled={busy} aria-label="Pivoter" title="Pivoter">
          <RotateCw size={19} />
        </button>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <div className="crop-actions">
        <button type="button" className="btn" onClick={onClose} disabled={busy}>Annuler</button>
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Envoi…' : 'Valider'}</button>
      </div>
    </Modal>
  )
}
