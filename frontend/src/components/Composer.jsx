import { useEffect, useRef, useState } from 'react'
import { Pencil, SendHorizontal, CornerUpLeft, X } from 'lucide-react'
import './Composer.css'

const MAX_LENGTH = 2000

// Zone de saisie : Entrée envoie, Maj+Entrée fait un retour à la ligne.
// Peut aussi répondre à un message (replyTo) ou en modifier un (editing).
export default function Composer({ onSend, onTyping, replyTo, editing, onCancelContext, onSaveEdit, onEditLast }) {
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

  // Passer en mode modification : le champ reprend le texte du message ; répondre : on place le curseur
  useEffect(() => {
    if (editing) setText(editing.content || '')
    if (editing || replyTo) {
      setError(null)
      requestAnimationFrame(() => { resize(); ref.current?.focus() })
    }
  }, [editing?.id, replyTo?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const content = text.trim()
    if (!content) return
    setError(null)

    if (editing) {
      if (content === editing.content) return onCancelContext()
      const result = await onSaveEdit(content)
      if (!result.ok) return setError(result.error)
      setText('')
      requestAnimationFrame(resize)
      return
    }

    setText('')
    signalTyping(false)
    requestAnimationFrame(resize)
    const result = await onSend(content)
    if (!result.ok) {
      setError(result.error)
      setText(content) // on rend le texte pour ne rien perdre
    }
  }

  const cancelContext = () => {
    if (editing) setText('')
    onCancelContext()
  }

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send()
    } else if (e.key === 'Escape' && (editing || replyTo)) {
      cancelContext()
    } else if (e.key === 'ArrowUp' && !text && !editing) {
      e.preventDefault()
      onEditLast?.() // ↑ dans un champ vide : modifier mon dernier message
    }
  }

  return (
    <div className="composer-wrap">
      {(editing || replyTo) && (
        <div className="composer-context">
          {editing ? <Pencil size={16} /> : <CornerUpLeft size={16} />}
          <div className="composer-context-text">
            <strong>{editing ? 'Modifier le message' : `Réponse à ${replyTo.username}`}</strong>
            <span>{editing ? editing.content : replyTo.content}</span>
          </div>
          <button className="icon-btn" onClick={cancelContext} aria-label="Annuler"><X size={17} /></button>
        </div>
      )}
      {error && <p className="error-text composer-error">{error}</p>}
      <div className="composer">
        <textarea ref={ref} rows={1} value={text} maxLength={MAX_LENGTH}
                  placeholder={editing ? 'Modifier le message…' : 'Écrire un message…'}
                  onChange={(e) => { setText(e.target.value); resize(); if (!editing) signalTyping(e.target.value.trim().length > 0) }}
                  onBlur={() => signalTyping(false)} onKeyDown={onKeyDown} />
        <button className="send-btn" onClick={send} disabled={!text.trim()} aria-label={editing ? 'Enregistrer' : 'Envoyer'}>
          <SendHorizontal size={20} />
        </button>
      </div>
    </div>
  )
}
