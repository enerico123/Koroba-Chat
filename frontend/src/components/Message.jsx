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
  return (
    <div className={`msg-row ${mine ? 'mine' : 'other'}`}>
      <div className="msg-col">
        {showSender && <span className="msg-sender">{message.username}</span>}
        <div className="msg-bubble">
          <p className="msg-text">{renderText(message.content)}</p>
        </div>
      </div>
    </div>
  )
}
