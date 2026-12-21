import { LogOut } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { formatListTime } from '../lib/format'
import { previewText } from '../lib/preview'
import { typingLabel } from '../hooks/useTyping'
import Avatar from './Avatar'
import NewGroupForm from './NewGroupForm'
import './Sidebar.css'

export default function Sidebar() {
  const { me, conversations, activeId, setActiveId, createGroup, onLogout, loaded, typingNames } = useApp()

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <Avatar name={me.username || '?'} size={38} />
        <span className="sidebar-username">{me.username}</span>
        <button className="icon-btn" onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter">
          <LogOut size={18} />
        </button>
      </div>

      <NewGroupForm onCreate={createGroup} />

      <div className="conv-list">
        {loaded && conversations.length === 0 && (
          <p className="conv-empty muted">Aucune conversation.<br />Crée un groupe pour commencer.</p>
        )}
        {conversations.map((conv) => {
          const unread = conv.unread_count > 0 && conv.id !== activeId
          const typing = typingLabel(typingNames(conv.id).filter(Boolean))
          return (
            <button key={conv.id} className={`conv-item ${conv.id === activeId ? 'active' : ''} ${unread ? 'unread' : ''}`}
                    onClick={() => setActiveId(conv.id)}>
              <Avatar name={conv.name || '?'} size={46} />
              <span className="conv-main">
                <span className="conv-top">
                  <span className="conv-name">{conv.name}</span>
                  <span className="conv-time">{formatListTime(conv.last_message?.created_at || conv.created_at)}</span>
                </span>
                <span className="conv-bottom">
                  <span className={`conv-preview ${typing ? 'typing' : ''}`}>{typing || previewText(conv, me.id)}</span>
                  {unread && <span className="badge">{conv.unread_count > 99 ? '99+' : conv.unread_count}</span>}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
