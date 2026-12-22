import { useState } from 'react'
import { Plus } from 'lucide-react'
import { QUICK_REACTIONS } from '../lib/emojis'
import EmojiPicker from './EmojiPicker'
import Popover from './Popover'
import './ReactionPicker.css'

// Réactions rapides + accès à tous les emojis (ordinateur)
export default function ReactionPicker({ onPick, onClose, anchor, align = 'left' }) {
  const [full, setFull] = useState(false)
  const pick = (emoji) => { onClose(); onPick(emoji) }

  return (
    <Popover key={full ? 'full' : 'quick'} anchor={anchor} side="top" align={align} onClose={onClose}
             className={full ? 'emoji-pop' : 'reaction-quick'} label="Réagir">
      {full ? <EmojiPicker onPick={pick} /> : (
        <>
          {QUICK_REACTIONS.map(e => <button key={e} onClick={() => pick(e)}>{e}</button>)}
          <button className="more" onClick={() => setFull(true)} aria-label="Plus d'emojis"><Plus size={18} /></button>
        </>
      )}
    </Popover>
  )
}
