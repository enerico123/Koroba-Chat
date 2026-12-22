import { useEffect, useRef, useState } from 'react'
import { EMOJI_CATEGORIES } from '../lib/emojis'
import './EmojiPicker.css'

// Sélecteur d'emojis par catégorie. Se ferme avec Échap ou un clic à l'extérieur.
export default function EmojiPicker({ onPick, onClose, className = '' }) {
  const [category, setCategory] = useState(EMOJI_CATEGORIES[0].id)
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

  const current = EMOJI_CATEGORIES.find(c => c.id === category)

  return (
    <div className={`emoji-picker ${className}`} ref={ref} role="dialog" aria-label="Choisir un emoji">
      <div className="emoji-tabs">
        {EMOJI_CATEGORIES.map(c => (
          <button key={c.id} className={c.id === category ? 'active' : ''} onClick={() => setCategory(c.id)}
                  title={c.label} aria-label={c.label}>{c.icon}</button>
        ))}
      </div>
      <div className="emoji-grid">
        {current.emojis.map(emoji => (
          <button key={emoji} onClick={() => onPick(emoji)}>{emoji}</button>
        ))}
      </div>
    </div>
  )
}
