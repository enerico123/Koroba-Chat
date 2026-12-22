import { useEffect, useRef } from 'react'
import './MessageMenu.css'

// Petit menu contextuel : se ferme avec Échap ou un clic à l'extérieur.
export default function MessageMenu({ items, onClose, align = 'left' }) {
  const ref = useRef(null)

  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div className={`msg-menu ${align}`} ref={ref} role="menu">
      {items.filter(Boolean).map((item) => (
        <button key={item.label} role="menuitem" className={item.danger ? 'danger' : ''}
                onClick={() => { onClose(); item.onClick() }}>
          {item.icon}{item.label}
        </button>
      ))}
    </div>
  )
}
