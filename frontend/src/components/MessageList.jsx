import { useLayoutEffect, useRef } from 'react'
import Message from './Message'
import './MessageList.css'

const GROUP_WINDOW_MS = 5 * 60 * 1000

// Liste des messages. Reste collée en bas, sauf si on a remonté l'historique.
export default function MessageList({ messages, meId, isGroup, loading }) {
  const ref = useRef(null)
  const stick = useRef(true)

  const onScroll = () => {
    const el = ref.current
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
  }

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const last = messages[messages.length - 1]
    if (stick.current || last?.sender_id === meId) el.scrollTop = el.scrollHeight
  }, [messages, meId])

  return (
    <div className="message-list" ref={ref} onScroll={onScroll}>
      {loading && <p className="list-note muted">Chargement…</p>}
      {!loading && messages.length === 0 && <p className="list-note muted">Aucun message. Dis bonjour 👋</p>}
      {messages.map((message, i) => {
        const prev = messages[i - 1]
        const sameAuthor = prev && prev.sender_id === message.sender_id
        const close = sameAuthor &&
          Date.parse(message.created_at.replace(' ', 'T') + 'Z') - Date.parse(prev.created_at.replace(' ', 'T') + 'Z') < GROUP_WINDOW_MS
        return (
          <Message key={message.id} message={message} mine={message.sender_id === meId}
                   showSender={isGroup && !close && message.sender_id !== meId} />
        )
      })}
    </div>
  )
}
