import { useState } from 'react'
import { EMOJI_CATEGORIES } from '../lib/emojis'
import './EmojiPicker.css'

// Grille d'emojis par catégorie, à placer dans un Popover ou une feuille
export default function EmojiPicker({ onPick }) {
  const [category, setCategory] = useState(EMOJI_CATEGORIES[0].id)
  const current = EMOJI_CATEGORIES.find(c => c.id === category)

  return (
    <div className="emoji-picker">
      <div className="emoji-grid" key={category}>
        {current.emojis.map(emoji => (
          <button key={emoji} type="button" onClick={() => onPick(emoji)}>{emoji}</button>
        ))}
      </div>
      <div className="emoji-tabs">
        {EMOJI_CATEGORIES.map(c => (
          <button key={c.id} type="button" className={c.id === category ? 'active' : ''} onClick={() => setCategory(c.id)}
                  title={c.label} aria-label={c.label}>{c.icon}</button>
        ))}
      </div>
    </div>
  )
}
