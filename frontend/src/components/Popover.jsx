import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useExit } from '../hooks/useExit'
import './Popover.css'

const GAP = 8

// Menu flottant en verre accroché à un bouton (anchor : ref). Choisit seul le côté où il y a la place,
// reste dans l'écran (il suit si le clavier s'ouvre), et se ferme avec Échap, un clic à l'extérieur, ou si son bouton défile.
export default function Popover({ anchor, side = 'bottom', align = 'left', className = '', role, label, onClose, children }) {
  const ref = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  const [pos, setPos] = useState(null)
  useExit(ref)

  const anchorTop = useRef(0)

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect()
    if (!a || !ref.current) return
    anchorTop.current = a.top
    const { offsetWidth: w, offsetHeight: h } = ref.current
    const vh = window.visualViewport?.height || window.innerHeight
    const below = vh - a.bottom - GAP * 2
    const above = a.top - GAP * 2
    const where = side === 'bottom' ? (h <= below || below >= above ? 'bottom' : 'top') : (h <= above || above >= below ? 'top' : 'bottom')
    const left = Math.min(Math.max(align === 'right' ? a.right - w : a.left, GAP), window.innerWidth - w - GAP)
    const top = Math.min(Math.max(where === 'bottom' ? a.bottom + GAP : a.top - h - GAP, GAP), vh - h - GAP)
    setPos({ left, top, transformOrigin: `${a.left + a.width / 2 - left}px ${where === 'bottom' ? '0%' : '100%'}` })
  }, [anchor, side, align])
  useLayoutEffect(place, [place])

  useEffect(() => {
    const outside = (e) => { if (!ref.current?.contains(e.target) && !anchor.current?.contains(e.target)) close.current() }
    const onKey = (e) => { if (e.key === 'Escape') close.current() }
    const onScroll = () => { if (Math.abs((anchor.current?.getBoundingClientRect().top ?? 0) - anchorTop.current) > 4) close.current() }
    const onResize = () => requestAnimationFrame(place) // après la mise à jour de --app-height
    document.addEventListener('mousedown', outside)
    document.addEventListener('touchstart', outside)
    document.addEventListener('scroll', onScroll, true)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('touchstart', outside)
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [anchor, place])

  return createPortal(
    <div ref={ref} className={`popover glass-thick ${className}`} role={role} aria-label={label}
         onMouseDown={(e) => e.preventDefault()} /* le champ de saisie garde le focus (clavier ouvert) */
         style={pos || { visibility: 'hidden', left: 0, top: 0 }}>
      {children}
    </div>,
    document.body
  )
}
