import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import Message from './Message'
import { formatDayLabel, isSameDay, parseServerDate } from '../lib/format'
import './MessageList.css'

const GROUP_WINDOW_MS = 5 * 60 * 1000

// Liste des messages : séparateurs de jour, groupement par auteur, collée en bas, historique infini vers le haut.
export default function MessageList({
  messages, meId, isGroup, loading, unreadAfterId = null,
  hasMoreBefore, hasMoreAfter, loadingOlder, loadingNewer, onLoadOlder, onLoadNewer, onJumpToLatest, onJumpTo,
  focus, onFocusDone, canDelete, onReply, onEdit, onDelete, onReact
}) {
  const ref = useRef(null)
  const stick = useRef(true)
  const anchor = useRef(null) // position avant de charger l'historique : on la restitue pour ne pas "sauter"
  const firstId = useRef(null)
  const [away, setAway] = useState(false)

  const onScroll = () => {
    const el = ref.current
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    stick.current = nearBottom && !hasMoreAfter
    setAway(!nearBottom || hasMoreAfter)

    if (el.scrollTop < 200 && hasMoreBefore && !loadingOlder) {
      anchor.current = { height: el.scrollHeight, top: el.scrollTop }
      onLoadOlder()
    }
    if (nearBottom && hasMoreAfter && !loadingNewer) onLoadNewer()
  }

  const scrollToBottom = useCallback((smooth = false) => {
    const el = ref.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  // Après un changement de la liste : garder la position (historique ajouté en haut) ou rester en bas
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const first = messages[0]?.id ?? null
    const last = messages[messages.length - 1]

    if (anchor.current && first !== firstId.current) {
      el.scrollTop = el.scrollHeight - anchor.current.height + anchor.current.top
      anchor.current = null
    } else if (!focus && (stick.current || last?.sender_id === meId) && !hasMoreAfter) {
      scrollToBottom()
    }
    firstId.current = first
  }, [messages, meId, scrollToBottom, hasMoreAfter, focus])

  // Va à un message en le faisant clignoter ; renvoie false s'il n'est pas (encore) dans la liste
  const reveal = useCallback((id) => {
    const el = ref.current?.querySelector(`[data-msg-id="${id}"]`)
    if (!el) return false
    el.scrollIntoView({ block: 'center', behavior: 'auto' })
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 1400)
    return true
  }, [])

  // Clic sur une citation : si le message est déjà chargé on y va, sinon on le charge
  const jumpTo = useCallback((id) => {
    const el = ref.current?.querySelector(`[data-msg-id="${id}"]`)
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      el.classList.add('flash')
      setTimeout(() => el.classList.remove('flash'), 1400)
    } else {
      onJumpTo(id)
    }
  }, [onJumpTo])

  // Cible demandée (résultat de recherche) : on attend qu'elle soit affichée
  useEffect(() => {
    if (focus && reveal(focus.id)) onFocusDone()
  }, [focus, messages, reveal, onFocusDone])

  return (
    <div className="message-list-wrap">
      <div className="message-list" ref={ref} onScroll={onScroll}>
        {loadingOlder && <p className="list-note muted">Chargement des messages précédents…</p>}
        {!hasMoreBefore && messages.length > 0 && <p className="list-note muted start">Début de la conversation</p>}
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
                       canDelete={canDelete(message)} onReply={onReply} onEdit={onEdit} onDelete={onDelete}
                       onJump={jumpTo} onReact={onReact} />
            </Fragment>
          )
        })}
        {loadingNewer && <p className="list-note muted">Chargement…</p>}
      </div>
      {away && (
        <button className="jump-btn" aria-label="Aller aux derniers messages"
                onClick={() => (hasMoreAfter ? onJumpToLatest() : scrollToBottom(true))}>
          <ArrowDown size={18} />
        </button>
      )}
    </div>
  )
}
