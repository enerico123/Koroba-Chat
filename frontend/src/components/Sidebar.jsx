import { LogOut } from 'lucide-react'
import { useApp } from '../state/AppContext'
import Avatar from './Avatar'
import NewGroupForm from './NewGroupForm'
import './Sidebar.css'

export default function Sidebar() {
  const { me, conversations, activeId, setActiveId, createGroup, onLogout, loaded } = useApp()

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
        {conversations.map((conv) => (
          <button key={conv.id} className={`conv-item ${conv.id === activeId ? 'active' : ''}`}
                  onClick={() => setActiveId(conv.id)}>
            <Avatar name={conv.name || '?'} size={44} />
            <span className="conv-name">{conv.name}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
