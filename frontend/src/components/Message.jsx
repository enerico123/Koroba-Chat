import { memo, useCallback, useRef, useState } from 'react'
import { AlertCircle, Ban, Clock, Copy, CornerUpLeft, Flag, MoreHorizontal, Pencil, SmilePlus, Trash2 } from 'lucide-react'
import { mediaLabel } from '../lib/preview'
import { formatHour, parseServerDate } from '../lib/format'
import Photo from './Photo'
import Gif from './Gif'
import VoiceMessage from './VoiceMessage'
import ReportModal from './ReportModal'
import ConfirmModal from './ConfirmModal'
import MessageMenu from './MessageMenu'
import ReactionPicker from './ReactionPicker'
import MessageSheet from './MessageSheet'
import { useIsTouch } from '../hooks/useMediaQuery'
import { useLongPress } from '../hooks/useLongPress'
import { useSwipeReply } from '../hooks/useSwipeReply'
import Avatar from './Avatar'
import { useApp } from '../state/AppContext'
import './Message.css'

const URL_RE = /(https?:\/\/[^\s<]+)/g

// Texte avec liens cliquables (http/https uniquement, jamais d'HTML injecté).
const renderText = (text) =>
  text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
      : part
  )

// Un à trois emojis seuls : affichés en grand, sans bulle
const EMOJI = String.raw`(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*)`
const BIG_EMOJI_RE = new RegExp(`^\\s*(?:${EMOJI}\\s*){1,3}$`, 'u')

// first / last : place dans une suite de messages du même auteur ; withAvatar : groupe, on réserve la place de l'avatar
function Message({ message, mine, meId, first, last, fresh, withAvatar, showSender, canDelete, onReply, onEdit, onDelete, onJump, onReact }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const touch = useIsTouch()
  const { retry, discard, block } = useApp()
  const [reporting, setReporting] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const openSheet = useCallback(() => setSheetOpen(true), [])
  const press = useLongPress(openSheet, { enabled: touch && !message.is_deleted && message.type !== 'system' && !message.local })
  const canAct = !message.is_deleted && !message.local && message.type !== 'system'
  const swipe = useSwipeReply(() => onReply(message), touch && canAct)
  const reactBtn = useRef(null)
  const moreBtn = useRef(null)
  const date = parseServerDate(message.created_at)

  // Double clic / double appui sur un message : ❤️ (une seule fois, sans jamais retirer le cœur déjà posé)
  const lastTap = useRef(0)
  const [heartPop, setHeartPop] = useState(false)
  const onBubbleClick = (e) => {
    if (message.is_deleted || message.local || !e.currentTarget.contains(e.target) || e.target.closest('a, button')) return
    const now = Date.now()
    if (now - lastTap.current > 350) { lastTap.current = now; return }
    lastTap.current = 0
    if (!message.reactions?.some(r => r.emoji === '❤️' && r.user_ids.includes(meId))) onReact(message, '❤️')
    setHeartPop(true)
    setTimeout(() => setHeartPop(false), 750)
  }

  if (message.type === 'system') {
    return <div className="msg-system"><span>{message.content}</span></div>
  }

  const deleted = message.is_deleted
  const quote = message.reply_to
  const bigEmoji = !deleted && !quote && !message.attachment && !message.gif && !message.voice && BIG_EMOJI_RE.test(message.content || '')

  const items = [
    { label: 'Répondre', icon: <CornerUpLeft size={16} />, onClick: () => onReply(message) },
    message.content && { label: 'Copier le texte', icon: <Copy size={16} />, onClick: () => navigator.clipboard?.writeText(message.content) },
    mine && !message.gif && !message.voice && { label: 'Modifier', icon: <Pencil size={16} />, onClick: () => onEdit(message) },
    !mine && !message.local && { label: 'Signaler', icon: <Flag size={16} />, onClick: () => setReporting(true) },
    !mine && !message.local && { label: `Bloquer ${message.username}`, icon: <Ban size={16} />, danger: true, onClick: () => setBlocking(true) },
    canDelete && { label: 'Supprimer', icon: <Trash2 size={16} />, danger: true, onClick: () => onDelete(message) }
  ]

  const actions = !deleted && !message.local && (
    <div className={`msg-actions ${menuOpen || pickerOpen ? 'open' : ''}`}>
      <div className="msg-more">
        <button className="icon-btn" ref={reactBtn} aria-label="Réagir" title="Réagir" onClick={() => setPickerOpen(o => !o)}>
          <SmilePlus size={16} />
        </button>
        {pickerOpen && (
          <ReactionPicker anchor={reactBtn} align={mine ? 'right' : 'left'} onClose={() => setPickerOpen(false)}
                          onPick={(emoji) => onReact(message, emoji)} />
        )}
      </div>
      <button className="icon-btn msg-reply-btn" aria-label="Répondre" title="Répondre" onClick={() => onReply(message)}>
        <CornerUpLeft size={16} />
      </button>
      <div className="msg-more">
        <button className="icon-btn" ref={moreBtn} aria-label="Plus d'actions" title="Plus d'actions" onClick={() => setMenuOpen(o => !o)}>
          <MoreHorizontal size={16} />
        </button>
        {menuOpen && <MessageMenu items={items} anchor={moreBtn} align={mine ? 'right' : 'left'} onClose={() => setMenuOpen(false)} />}
      </div>
    </div>
  )

  return (
    <div className={`msg-row ${mine ? 'mine' : 'other'} ${message.local ? 'local' : ''} ${first ? 'first' : ''} ${last ? 'last' : ''} ${fresh ? 'fresh' : ''}`}
         data-msg-id={message.id} {...swipe}>
      {touch && canAct && <span className="swipe-hint" aria-hidden="true"><CornerUpLeft size={17} /></span>}
      {withAvatar && <span className="msg-avatar">{last && <Avatar name={message.username} userId={message.sender_id} version={message.sender_avatar_v} size={30} />}</span>}
      <div className="msg-col">
        {showSender && <span className="msg-sender">{message.username}</span>}
        <div className="msg-line">
          {mine && actions}
          <div className={`msg-bubble ${deleted ? 'deleted' : ''} ${!deleted && (message.attachment || message.gif) ? 'has-photo' : ''} ${bigEmoji ? 'big-emoji' : ''} ${!deleted && message.gif && !quote ? 'gif-only' : ''} ${!deleted && message.voice ? 'has-voice' : ''}`} {...press} onClick={onBubbleClick}
               title={date ? date.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }) : undefined}>
            {quote && !deleted && (
              <button className="msg-quote" onClick={() => onJump(quote.id)}>
                <strong>{quote.username}</strong>
                <span>{quote.is_deleted ? 'Message supprimé' : quote.content || mediaLabel(quote)}</span>
              </button>
            )}
            {deleted
              ? <span className="msg-deleted-text">Ce message a été supprimé</span>
              : (<>
                  {message.attachment && <Photo attachment={message.attachment} />}
                  {message.gif && <Gif gif={message.gif} />}
                  {message.voice && <VoiceMessage voice={message.voice} />}
                  {message.content ? <span className="msg-text">{renderText(message.content)}</span> : null}
                </>)}
            {heartPop && <span className="heart-pop" aria-hidden="true">❤️</span>}
            {message.local ? (
              <span className="msg-time msg-status" aria-label={message.status === 'failed' ? 'Non envoyé' : 'Envoi en cours'}>
                {message.status === 'failed' ? <AlertCircle size={12} /> : <Clock size={12} />}
              </span>
            ) : date && (
              <time className="msg-time" dateTime={date.toISOString()}>
                {message.edited_at && !deleted && 'modifié · '}{formatHour(date)}
              </time>
            )}
          </div>
          {!mine && actions}
        </div>
        {message.local && message.status === 'failed' && (
          <div className="msg-failed" role="alert">
            <span>{message.error || 'Non envoyé'}</span>
            <button onClick={() => retry(message.clientId)}>Réessayer</button>
            <button onClick={() => discard(message.clientId)}>Supprimer</button>
          </div>
        )}
        {!deleted && message.reactions?.length > 0 && (
          <div className="reactions">
            {message.reactions.map(r => (
              <button key={r.emoji} className={`reaction ${r.user_ids.includes(meId) ? 'mine' : ''}`}
                      onClick={() => onReact(message, r.emoji)}
                      title={r.user_ids.includes(meId) ? 'Retirer ma réaction' : 'Réagir aussi'}>
                <span>{r.emoji}</span><span className="count">{r.user_ids.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {reporting && <ReportModal message={message} onClose={() => setReporting(false)} />}
      {blocking && (
        <ConfirmModal title={`Bloquer ${message.username} ?`} danger confirmLabel="Bloquer"
                      message="Tu ne verras plus ses messages, et cette personne ne pourra plus t'écrire en privé. Tu peux la débloquer à tout moment dans Mon profil."
                      onClose={() => setBlocking(false)} onConfirm={() => block(message.sender_id)} />
      )}
      {sheetOpen && (
        <MessageSheet message={message} meId={meId} items={items} onReact={(emoji) => onReact(message, emoji)}
                      onClose={() => setSheetOpen(false)} />
      )}
    </div>
  )
}

export default memo(Message)
