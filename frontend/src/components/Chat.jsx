import { useMemo, useState } from 'react'
import { UserPlus } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { typingLabel } from '../hooks/useTyping'
import { useNow } from '../hooks/useNow'
import { convTitle } from '../lib/conversation'
import { formatLastSeen } from '../lib/format'
import { useMessages } from '../hooks/useMessages'
import Avatar from './Avatar'
import MessageList from './MessageList'
import Composer from './Composer'
import AddMemberModal from './AddMemberModal'
import GroupInfoModal from './GroupInfoModal'
import './Chat.css'

export default function Chat() {
  const { active, me, presence, typingNames, sendTyping } = useApp()
  const [showAdd, setShowAdd] = useState(false)
  const [showInfo, setShowInfo] = useState(false)
  const now = useNow()
  const { messages, loading, send } = useMessages(active?.id)
  // Position de lecture au moment où on ouvre la conversation (le séparateur ne bouge plus ensuite)
  const unreadAfterId = useMemo(() => (active?.unread_count > 0 ? active.last_read_message_id : null), [active?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!active) {
    return <div className="chat-empty muted">Choisis une conversation pour commencer 💬</div>
  }

  const typing = typingLabel(typingNames(active.id).filter(Boolean))
  const other = active.other_user
  let subtitle
  if (active.is_group) {
    const onlineCount = active.member_ids.filter(id => id === me.id || presence.online.has(id)).length
    subtitle = `${active.member_ids.length} membres · ${onlineCount} en ligne`
  } else if (other) {
    subtitle = presence.online.has(other.id)
      ? 'en ligne'
      : `vu ${formatLastSeen(presence.lastSeen[other.id] || other.last_seen, now)}`
  }

  return (
    <section className="chat">
      <header className="chat-header">
        <button className="chat-title-btn" onClick={() => active.is_group && setShowInfo(true)} disabled={!active.is_group}
                aria-label={active.is_group ? 'Infos du groupe' : undefined}>
          <Avatar name={convTitle(active)} size={38} online={other ? presence.online.has(other.id) : undefined} />
          <div className="chat-title">
            <h2>{convTitle(active)}</h2>
            {(typing || subtitle) && <span className={`chat-sub ${typing ? 'typing' : ''}`}>{typing || subtitle}</span>}
          </div>
        </button>
        {active.is_group && active.is_admin && (
          <button className="icon-btn" onClick={() => setShowAdd(true)} aria-label="Ajouter un membre" title="Ajouter un membre">
            <UserPlus size={19} />
          </button>
        )}
      </header>

      <MessageList key={active.id} messages={messages} meId={me.id} isGroup={!!active.is_group} loading={loading} unreadAfterId={unreadAfterId} />
      <Composer key={active.id} onSend={send} onTyping={(isTyping) => sendTyping(active.id, isTyping)} />

      {showInfo && <GroupInfoModal conversation={active} onClose={() => setShowInfo(false)} />}
      {showAdd && <AddMemberModal conversation={active} onClose={() => setShowAdd(false)} />}
    </section>
  )
}
