import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useExit } from '../hooks/useExit'
import { useSheetDrag } from '../hooks/useSheetDrag'
import './Modal.css'

// Fenêtre modale : se ferme avec Échap ou un clic à l'extérieur ; sur téléphone, feuille à tirer vers le bas.
export default function Modal({ title, onClose, children, width = 420 }) {
  const overlay = useRef(null)
  const sheet = useRef(null)
  const header = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useExit(overlay)
  useSheetDrag(sheet, header, onClose)

  useEffect(() => {
    const before = document.activeElement
    if (!sheet.current.contains(before)) sheet.current.focus({ preventScroll: true })
    // Fenêtres superposées : seule celle du dessus réagit à Échap
    const onKey = (e) => {
      const open = document.querySelectorAll('.modal-overlay:not(.closing)')
      if (e.key === 'Escape' && open[open.length - 1] === overlay.current) close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (before?.isConnected && !window.matchMedia('(pointer: coarse)').matches) before.focus?.({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div className="modal-overlay" ref={overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal glass-thick" ref={sheet} style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="modal-header" ref={header}>
          <h3>{title}</h3>
          <button className="icon-btn modal-close" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body
  )
}
