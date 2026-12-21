import { formatHour, parseServerDate } from '../lib/format'
import './Message.css'

const URL_RE = /(https?:\/\/[^\s<]+)/g

// Texte avec liens cliquables (http/https uniquement, jamais d'HTML injecté).
const renderText = (text) =>
  text.split(URL_RE).map((part, i) =>
    /^https?:\/\//.test(part)
      ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a>
      : part
  )

export default function Message({ message, mine, showSender }) {
  const date = parseServerDate(message.created_at)

  if (message.type === 'system') {
    return <div className="msg-system"><span>{message.content}</span></div>
  }

  return (
    <div className={`msg-row ${mine ? 'mine' : 'other'}`}>
      <div className="msg-col">
        {showSender && <span className="msg-sender">{message.username}</span>}
        <div className="msg-bubble" title={date ? date.toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }) : undefined}>
          <span className="msg-text">{renderText(message.content)}</span>
          {date && <time className="msg-time" dateTime={date.toISOString()}>{formatHour(date)}</time>}
        </div>
      </div>
    </div>
  )
}
