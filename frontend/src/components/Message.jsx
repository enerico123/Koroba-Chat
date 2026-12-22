import { useState } from 'react'
import { Copy, CornerUpLeft, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { formatHour, parseServerDate } from '../lib/format'
import MessageMenu from './MessageMenu'
import './Message.css'

const URL_RE = /(https?:\/\/[^\s<]+)/g

// Texte avec liens cliquables (http/https uniquement, jamais d'HTML injecté).
const renderText = (text) =>
  text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
      : part
  )

export default function Message({ message, mine, showSender, canDelete, onReply, onEdit, onDelete, onJump }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const date = parseServerDate(message.created_at)

  if (message.type === 'system') {
    return <div className="msg-system"><span>{message.content}</span></div>
  }

  const deleted = message.is_deleted
  const quote = message.reply_to

  const items = [
    { label: 'Répondre', icon: <CornerUpLeft size={16} />, onClick: () => onReply(message) },
    { label: 'Copier le texte', icon: <Copy size={16} />, onClick: () => navigator.clipboard?.writeText(message.content) },
    mine && { label: 'Modifier', icon: <Pencil size={16} />, onClick: () => onEdit(message) },
    canDelete && { label: 'Supprimer', icon: <Trash2 size={16} />, danger: true, onClick: () => onDelete(message) }
  ]

  const actions = !deleted && (
    <div className={`msg-actions ${menuOpen ? 'open' : ''}`}>
      <button className="icon-btn" aria-label="Répondre" title="Répondre" onClick={() => onReply(message)}>
        <CornerUpLeft size={16} />
      </button>
      <div className="msg-more">
        <button className="icon-btn" aria-label="Plus d'actions" title="Plus d'actions" onClick={() => setMenuOpen(o => !o)}>
          <MoreHorizontal size={16} />
        </button>
        {menuOpen && <MessageMenu items={items} align={mine ? 'right' : 'left'} onClose={() => setMenuOpen(false)} />}
      </div>
    </div>
  )

  return (
    <div className={`msg-row ${mine ? 'mine' : 'other'}`} data-msg-id={message.id}>
      <div className="msg-col">
        {showSender && <span className="msg-sender">{message.username}</span>}
        <div className="msg-line">
          {mine && actions}
          <div className={`msg-bubble ${deleted ? 'deleted' : ''}`}
               title={date ? date.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }) : undefined}>
            {quote && !deleted && (
              <button className="msg-quote" onClick={() => onJump(quote.id)}>
                <strong>{quote.username}</strong>
                <span>{quote.is_deleted ? 'Message supprimé' : quote.content}</span>
              </button>
            )}
            {deleted
              ? <span className="msg-deleted-text">Ce message a été supprimé</span>
              : <span className="msg-text">{renderText(message.content)}</span>}
            {date && (
              <time className="msg-time" dateTime={date.toISOString()}>
                {message.edited_at && !deleted && 'modifié · '}{formatHour(date)}
              </time>
            )}
          </div>
          {!mine && actions}
        </div>
      </div>
    </div>
  )
}
