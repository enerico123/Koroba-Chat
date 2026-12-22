import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown } from 'lucide-react'
import Message from './Message'
import { formatDayLabel, isSameDay, parseServerDate } from '../lib/format'
import './MessageList.css'

const GROUP_WINDOW_MS = 5 * 60 * 1000

// Même clé pendant l'envoi et une fois arrivé sur le serveur : la bulle n'est pas recréée
const keyOf = (m) => m.clientId || m.client_id || m.id

// Deux messages à la suite, du même auteur et rapprochés : ils forment un bloc
const together = (a, b) => {
  if (!a || !b || a.type === 'system' || b.type === 'system' || a.sender_id !== b.sender_id) return false
  const da = parseServerDate(a.created_at), db = parseServerDate(b.created_at)
  return !!da && !!db && isSameDay(da, db) && db - da < GROUP_WINDOW_MS
}

const Skeleton = () => (
  <div className="skeleton msg-skeleton" aria-label="Chargement">
    {[46, 62, 34, 55, 28, 48].map((w, i) => <i key={i} className={i % 3 === 2 ? 'mine' : ''} style={{ width: `${w}%` }} />)}
  </div>
)

// Liste des messages : séparateurs de jour, groupement par auteur, collée en bas, historique infini vers le haut.
export default function MessageList({
  messages, meId, isGroup, loading, unreadAfterId = null,
  hasMoreBefore, hasMoreAfter, loadingOlder, loadingNewer, onLoadOlder, onLoadNewer, onJumpToLatest, onJumpTo,
  focus, onFocusDone, typing, canDelete, onReply, onEdit, onDelete, onReact
}) {
  const ref = useRef(null)
  const stick = useRef(true)
  const anchor = useRef(null) // position avant de charger l'historique : on la restitue pour ne pas "sauter"
  const firstId = useRef(null)
  const [away, setAway] = useState(false)

  // Nouveaux messages arrivés en bas : eux seuls apparaissent avec une animation (pas l'historique)
  const lastKey = useRef(null)
  const freshKeys = useRef(new Set())
  useMemo(() => {
    if (!messages.length) return
    const at = lastKey.current === null ? -1 : messages.findIndex(m => keyOf(m) === lastKey.current)
    const added = at >= 0 ? messages.slice(at + 1) : []
    if (added.length <= 3) added.forEach(m => freshKeys.current.add(keyOf(m)))
    lastKey.current = keyOf(messages[messages.length - 1])
  }, [messages])

  const onScroll = () => {
    const el = ref.current
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
    stick.current = nearBottom && !hasMoreAfter
    setAway(!nearBottom || hasMoreAfter)

    if (el.scrollTop < 200 && hasMoreBefore && !loadingOlder && !loading) {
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

  // La zone visible change (clavier, réponse en cours, photo jointe) ou « écrit… » apparaît : on reste collé en bas
  useEffect(() => {
    const ro = new ResizeObserver(() => { if (stick.current && !focus) scrollToBottom() })
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [scrollToBottom, focus])
  useLayoutEffect(() => { if (typing && stick.current && !focus) scrollToBottom() }, [typing, focus, scrollToBottom])

  // Va à un message en le faisant clignoter ; renvoie false s'il n'est pas (encore) dans la liste
  const reveal = useCallback((id) => {
    const el = ref.current?.querySelector(`[data-msg-id="${id}"]`)
    if (!el) return false
    stick.current = false // onScroll recalculera
    el.scrollIntoView({ block: 'center', behavior: 'auto' })
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 1400)
    return true
  }, [])

  // Clic sur une citation : si le message est déjà chargé on y va, sinon on le charge
  const jumpTo = useCallback((id) => {
    const el = ref.current?.querySelector(`[data-msg-id="${id}"]`)
    if (el) {
      stick.current = false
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

  // Séparateur « Nouveaux messages » : un seul, avant le premier message reçu non lu
  const firstUnreadAt = unreadAfterId === null ? -1
    : messages.findIndex(m => m.type !== 'system' && m.id > unreadAfterId && m.sender_id !== meId)

  return (
    <div className="message-list-wrap">
      <div className="message-list" ref={ref} onScroll={onScroll}>
        {loadingOlder && <p className="list-note muted">Chargement des messages précédents…</p>}
        {!hasMoreBefore && messages.length > 0 && <p className="list-note muted start">Début de la conversation</p>}
        {loading && messages.length === 0 && <Skeleton />}
        {!loading && messages.length === 0 && <div className="list-empty"><span>👋</span><strong>Dis bonjour !</strong><p className="muted">C'est le début de votre discussion.</p></div>}
        {messages.map((message, i) => {
          const prev = messages[i - 1]
          const date = parseServerDate(message.created_at)
          const prevDate = prev && parseServerDate(prev.created_at)
          const newDay = !prevDate || !date || !isSameDay(prevDate, date)
          const firstUnread = i === firstUnreadAt
          const first = firstUnread || !together(prev, message)
          const mine = message.sender_id === meId
          const key = keyOf(message)

          return (
            <Fragment key={key}>
              {newDay && date && <div className="day-divider"><span>{formatDayLabel(date)}</span></div>}
              {firstUnread && <div className="unread-divider"><span>Nouveaux messages</span></div>}
              <Message message={message} mine={mine} meId={meId} first={first} last={!together(message, messages[i + 1])}
                       fresh={freshKeys.current.has(key)} withAvatar={isGroup && !mine} showSender={isGroup && first && !mine}
                       canDelete={canDelete(message)} onReply={onReply} onEdit={onEdit} onDelete={onDelete}
                       onJump={jumpTo} onReact={onReact} />
            </Fragment>
          )
        })}
        {loadingNewer && <p className="list-note muted">Chargement…</p>}
        {typing && !hasMoreAfter && <div className={`typing-row ${isGroup ? 'in-group' : ''}`} aria-hidden="true"><span /><span /><span /></div>}
      </div>
      {away && (
        <button className="jump-btn glass" aria-label="Aller aux derniers messages"
                onClick={() => (hasMoreAfter ? onJumpToLatest() : scrollToBottom(true))}>
          <ArrowDown size={18} />
        </button>
      )}
    </div>
  )
}
