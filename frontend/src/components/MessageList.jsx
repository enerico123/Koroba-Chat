import { Fragment, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import Message from './Message'
import { formatDayLabel, isSameDay, parseServerDate } from '../lib/format'
import './MessageList.css'

const GROUP_WINDOW_MS = 5 * 60 * 1000

// Liste des messages : séparateurs de jour, groupement par auteur, collée en bas
// (sauf si on a remonté l'historique : un bouton permet alors de redescendre).
export default function MessageList({ messages, meId, isGroup, loading, unreadAfterId = null, canDelete, onReply, onEdit, onDelete, onReact }) {
  const ref = useRef(null)
  const stick = useRef(true)
  const [away, setAway] = useState(false) // true quand on n'est pas en bas

  const onScroll = () => {
    const el = ref.current
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    stick.current = nearBottom
    setAway(!nearBottom)
  }

  const scrollToBottom = useCallback((smooth = false) => {
    const el = ref.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  // Aller à un message (clic sur une citation) en le faisant clignoter
  const jumpTo = useCallback((id) => {
    const el = ref.current?.querySelector(`[data-msg-id="${id}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 1400)
  }, [])

  useLayoutEffect(() => {
    const last = messages[messages.length - 1]
    if (stick.current || last?.sender_id === meId) scrollToBottom()
  }, [messages, meId, scrollToBottom])

  return (
    <div className="message-list-wrap">
      <div className="message-list" ref={ref} onScroll={onScroll}>
        {loading && <p className="list-note muted">Chargement…</p>}
        {!loading && messages.length === 0 && <p className="list-note muted">Aucun message. Dis bonjour 👋</p>}
        {messages.map((message, i) => {
          const prev = messages[i - 1]
          const date = parseServerDate(message.created_at)
          const prevDate = prev && parseServerDate(prev.created_at)
          const newDay = !prevDate || !date || !isSameDay(prevDate, date)
          const sameAuthor = prev && prev.type !== 'system' && message.type !== 'system' && prev.sender_id === message.sender_id
          const close = sameAuthor && !newDay && date && prevDate && date - prevDate < GROUP_WINDOW_MS
          const firstUnread = unreadAfterId !== null && message.type !== 'system' && message.id > unreadAfterId && message.sender_id !== meId &&
            !(prev && prev.type !== 'system' && prev.id > unreadAfterId && prev.sender_id !== meId)

          return (
            <Fragment key={message.id}>
              {newDay && date && <div className="day-divider"><span>{formatDayLabel(date)}</span></div>}
              {firstUnread && <div className="unread-divider"><span>Nouveaux messages</span></div>}
              <Message message={message} mine={message.sender_id === meId} meId={meId}
                       showSender={isGroup && (!close || firstUnread) && message.sender_id !== meId}
                       canDelete={canDelete(message)} onReply={onReply} onEdit={onEdit} onDelete={onDelete} onJump={jumpTo} onReact={onReact} />
            </Fragment>
          )
        })}
      </div>
      {away && (
        <button className="jump-btn" onClick={() => scrollToBottom(true)} aria-label="Aller aux derniers messages">
          <ArrowDown size={18} />
        </button>
      )}
    </div>
  )
}
