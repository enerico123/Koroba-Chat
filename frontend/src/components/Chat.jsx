import { useMemo, useState } from 'react'
import { UserPlus } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { useMessages } from '../hooks/useMessages'
import Avatar from './Avatar'
import MessageList from './MessageList'
import Composer from './Composer'
import AddMemberModal from './AddMemberModal'
import './Chat.css'

export default function Chat() {
  const { active, me } = useApp()
  const [showAdd, setShowAdd] = useState(false)
  const { messages, loading, send } = useMessages(active?.id)
  // Position de lecture au moment où on ouvre la conversation (le séparateur ne bouge plus ensuite)
  const unreadAfterId = useMemo(() => (active?.unread_count > 0 ? active.last_read_message_id : null), [active?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!active) {
    return <div className="chat-empty muted">Choisis une conversation pour commencer 💬</div>
  }

  return (
    <section className="chat">
      <header className="chat-header">
        <Avatar name={active.name || '?'} size={38} />
        <h2>{active.name}</h2>
        <button className="icon-btn" onClick={() => setShowAdd(true)} aria-label="Ajouter un membre" title="Ajouter un membre">
          <UserPlus size={19} />
        </button>
      </header>

      <MessageList key={active.id} messages={messages} meId={me.id} isGroup={!!active.is_group} loading={loading} unreadAfterId={unreadAfterId} />
      <Composer onSend={send} />

      {showAdd && <AddMemberModal conversationId={active.id} onClose={() => setShowAdd(false)} />}
    </section>
  )
}
