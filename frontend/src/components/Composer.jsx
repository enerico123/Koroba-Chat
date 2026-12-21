import { useEffect, useRef, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import './Composer.css'

const MAX_LENGTH = 2000

// Zone de saisie : Entrée envoie, Maj+Entrée fait un retour à la ligne.
export default function Composer({ onSend, onTyping }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(null)
  const ref = useRef(null)
  const lastTypingSent = useRef(0)

  // Signale "j'écris" au plus toutes les 2,5 s ; "j'ai arrêté" dès que le champ se vide, à l'envoi ou en quittant
  const signalTyping = (isTyping) => {
    if (!onTyping) return
    const now = Date.now()
    if (isTyping && now - lastTypingSent.current < 2500) return
    lastTypingSent.current = isTyping ? now : 0
    onTyping(isTyping)
  }
  useEffect(() => () => { if (lastTypingSent.current) onTyping?.(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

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
    signalTyping(false)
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
                  onChange={(e) => { setText(e.target.value); resize(); signalTyping(e.target.value.trim().length > 0) }}
                  onBlur={() => signalTyping(false)} onKeyDown={onKeyDown} />
        <button className="send-btn" onClick={send} disabled={!text.trim()} aria-label="Envoyer">
          <SendHorizontal size={20} />
        </button>
      </div>
    </div>
  )
}
