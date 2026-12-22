import { useState } from 'react'
import { Bell, BellOff, LogOut, Search, SquarePen } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { formatListTime } from '../lib/format'
import { previewText } from '../lib/preview'
import { typingLabel } from '../hooks/useTyping'
import Avatar from './Avatar'
import NewChatModal from './NewChatModal'
import NotificationsModal from './NotificationsModal'
import InstallBanner from './InstallBanner'
import VerifyEmailBanner from './VerifyEmailBanner'
import ProfileModal from './ProfileModal'
import { convTitle } from '../lib/conversation'
import './Sidebar.css'

export default function Sidebar() {
  const { me, conversations, activeId, setActiveId, onLogout, loaded, typingNames, presence, blockedIds } = useApp()
  const [showNew, setShowNew] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [filter, setFilter] = useState('')

  const shown = filter.trim()
    ? conversations.filter(c => convTitle(c).toLowerCase().includes(filter.trim().toLowerCase()))
    : conversations

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <button className="avatar-btn" onClick={() => setShowProfile(true)} aria-label="Mon profil" title="Mon profil">
          <Avatar name={me.username || '?'} userId={me.id} version={me.avatar_v} size={38} />
        </button>
        <span className="sidebar-username">{me.username}</span>
        <button className="icon-btn" onClick={() => setShowNew(true)} aria-label="Nouvelle discussion" title="Nouvelle discussion">
          <SquarePen size={18} />
        </button>
        <button className="icon-btn" onClick={() => setShowNotifs(true)} aria-label="Notifications" title="Notifications">
          <Bell size={18} />
        </button>
        <button className="icon-btn" onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter">
          <LogOut size={18} />
        </button>
      </div>

      <VerifyEmailBanner />
      <InstallBanner />

      <div className="sidebar-search">
        <Search size={15} />
        <input placeholder="Rechercher une conversation" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      <div className="conv-list">
        {loaded && conversations.length === 0 && (
          <p className="conv-empty muted">Aucune conversation.<br />Clique sur ✏️ pour en commencer une.</p>
        )}
        {loaded && conversations.length > 0 && shown.length === 0 && <p className="conv-empty muted">Aucun résultat.</p>}
        {shown.map((conv) => {
          const unread = conv.unread_count > 0 && conv.id !== activeId
          const typing = typingLabel(typingNames(conv.id).filter(Boolean))
          return (
            <button key={conv.id} className={`conv-item ${conv.id === activeId ? 'active' : ''} ${unread ? 'unread' : ''}`}
                    onClick={() => setActiveId(conv.id)}>
              <Avatar name={convTitle(conv)} userId={conv.other_user?.id} convId={conv.is_group ? conv.id : undefined}
                      version={conv.is_group ? conv.avatar_v : conv.other_user?.avatar_v} size={46}
                      online={conv.other_user ? presence.online.has(conv.other_user.id) : undefined} />
              <span className="conv-main">
                <span className="conv-top">
                  <span className="conv-name">{convTitle(conv)}</span>
                  {conv.muted && <BellOff size={13} className="conv-muted" aria-label="Notifications coupées" />}
                  <span className="conv-time">{formatListTime(conv.last_message?.created_at || conv.created_at)}</span>
                </span>
                <span className="conv-bottom">
                  <span className={`conv-preview ${typing ? 'typing' : ''}`}>{typing || previewText(conv, me.id, blockedIds)}</span>
                  {unread && <span className={`badge ${conv.muted ? 'muted-badge' : ''}`}>{conv.unread_count > 99 ? '99+' : conv.unread_count}</span>}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      {showNew && <NewChatModal onClose={() => setShowNew(false)} />}
      {showNotifs && <NotificationsModal onClose={() => setShowNotifs(false)} />}
      {showProfile && <ProfileModal onClose={() => setShowProfile(false)} />}
    </aside>
  )
}
