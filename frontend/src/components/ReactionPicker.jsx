import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { QUICK_REACTIONS } from '../lib/emojis'
import EmojiPicker from './EmojiPicker'
import './ReactionPicker.css'

// Réactions rapides + accès à tous les emojis.
export default function ReactionPicker({ onPick, onClose, align = 'left' }) {
  const [full, setFull] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (full) return
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose() }
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [full, onClose])

  const pick = (emoji) => { onClose(); onPick(emoji) }

  if (full) return <EmojiPicker className={`reaction-full ${align}`} onPick={pick} onClose={onClose} />

  return (
    <div className={`reaction-quick ${align}`} ref={ref}>
      {QUICK_REACTIONS.map(e => <button key={e} onClick={() => pick(e)}>{e}</button>)}
      <button className="more" onClick={() => setFull(true)} aria-label="Plus d'emojis"><Plus size={16} /></button>
    </div>
  )
}
