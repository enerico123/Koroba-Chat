import { useRef, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import './Composer.css'

const MAX_LENGTH = 2000

// Zone de saisie : Entrée envoie, Maj+Entrée fait un retour à la ligne.
export default function Composer({ onSend }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const ref = useRef(null)

  const resize = () => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }

  const send = async () => {
    const content = text.trim()
    if (!content) return
    setError(null)
    setText('')
    requestAnimationFrame(resize)
    const result = await onSend(content)
    if (!result.ok) {
      setError(result.error)
      setText(content) // on rend le texte pour ne rien perdre
    }
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    }
  }

  return (
    <div className="composer-wrap">
      {error && <p className="error-text composer-error">{error}</p>}
      <div className="composer">
        <textarea ref={ref} rows={1} value={text} maxLength={MAX_LENGTH} placeholder="Écrire un message…"
                  onChange={(e) => { setText(e.target.value); resize() }} onKeyDown={onKeyDown} />
        <button className="send-btn" onClick={send} disabled={!text.trim()} aria-label="Envoyer">
          <SendHorizontal size={20} />
        </button>
      </div>
    </div>
  )
}
