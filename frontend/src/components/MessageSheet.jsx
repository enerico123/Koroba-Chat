import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus } from 'lucide-react'
import { QUICK_REACTIONS } from '../lib/emojis'
import EmojiPicker from './EmojiPicker'
import './MessageSheet.css'

// Feuille d'actions affichée en bas de l'écran après un appui long sur un message (mobile).
export default function MessageSheet({ message, meId, items, onReact, onClose }) {
  const [moreEmojis, setMoreEmojis] = useState(false)
  const [armed, setArmed] = useState(false)
  useEffect(() => { const t = setTimeout(() => setArmed(true), 350); return () => clearTimeout(t) }, [])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const react = (emoji) => { onClose(); onReact(emoji) }

  return createPortal(
    <div className="sheet-overlay" style={armed ? undefined : { pointerEvents: 'none' }} onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Actions du message" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {moreEmojis ? (
          <EmojiPicker className="sheet-picker" onPick={react} onClose={() => setMoreEmojis(false)} />
        ) : (
          <>
            <div className="sheet-reactions">
              {QUICK_REACTIONS.map(e => (
                <button key={e} onClick={() => react(e)} className={message.reactions?.some(r => r.emoji === e && r.user_ids.includes(meId)) ? 'on' : ''}>{e}</button>
              ))}
              <button className="more" onClick={() => setMoreEmojis(true)} aria-label="Plus d'emojis"><Plus size={20} /></button>
            </div>
            <div className="sheet-items">
              {items.filter(Boolean).map(item => (
                <button key={item.label} className={item.danger ? 'danger' : ''} onClick={() => { onClose(); item.onClick() }}>
                  {item.icon}<span>{item.label}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
