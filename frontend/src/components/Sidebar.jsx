import { useState } from 'react'
import { Bell, BellOff, Search, SquarePen, X } from 'lucide-react'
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
  const { me, conversations, activeId, setActiveId, loaded, typingNames, presence, blockedIds } = useApp()
  const [showNew, setShowNew] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const [showProfile, setShowProfile] = useState(false)
  const [filter, setFilter] = useState('')

  const shown = filter.trim()
    ? conversations.filter(c => convTitle(c).toLowerCase().includes(filter.trim().toLowerCase()))
    : conversations

  return (
    <aside className="sidebar glass">
      <div className="sidebar-header">
        <button className="avatar-btn" onClick={() => setShowProfile(true)} aria-label="Mon profil" title="Mon profil">
          <Avatar name={me.username || '?'} userId={me.id} version={me.avatar_v} size={40} />
        </button>
        <span className="sidebar-space" />
        <button className="icon-btn" onClick={() => setShowNotifs(true)} aria-label="Notifications" title="Notifications">
          <Bell size={20} />
        </button>
        <button className="icon-btn" onClick={() => setShowNew(true)} aria-label="Nouvelle discussion" title="Nouvelle discussion">
          <SquarePen size={20} />
        </button>
      </div>
      <h1 className="sidebar-title">Discussions</h1>

      <VerifyEmailBanner />
      <InstallBanner />

      <div className="sidebar-search">
        <Search size={17} />
        <input placeholder="Rechercher" aria-label="Rechercher une discussion" value={filter} autoComplete="off" autoCorrect="off"
               enterKeyHint="search" onChange={(e) => setFilter(e.target.value)} />
        {filter && <button type="button" onClick={() => setFilter('')} aria-label="Effacer"><X size={13} strokeWidth={3} /></button>}
      </div>

      <div className="conv-list">
        {!loaded && (
          <div className="skeleton conv-skeleton" aria-label="Chargement">
            {[52, 68, 44, 60, 50].map((w, i) => <div key={i}><i /><span><i style={{ width: `${w}%` }} /><i style={{ width: `${w + 20}%` }} /></span></div>)}
          </div>
        )}
        {loaded && conversations.length === 0 && (
          <div className="conv-empty">
            <strong>Aucune discussion</strong>
            <p className="muted">Trouve tes amis par leur pseudo et écris-leur.</p>
            <button className="btn btn-primary" onClick={() => setShowNew(true)}><SquarePen size={16} /> Nouvelle discussion</button>
          </div>
        )}
        {loaded && conversations.length > 0 && shown.length === 0 && <p className="conv-empty muted">Aucun résultat pour « {filter.trim()} ».</p>}
        {shown.map((conv) => {
          const unread = conv.unread_count > 0 && conv.id !== activeId
          const typing = typingLabel(typingNames(conv.id).filter(Boolean))
          return (
            <button key={conv.id} className={`conv-item ${conv.id === activeId ? 'active' : ''} ${unread ? 'unread' : ''}`}
                    onClick={() => setActiveId(conv.id)}>
              <Avatar name={convTitle(conv)} userId={conv.other_user?.id} convId={conv.is_group ? conv.id : undefined}
                      version={conv.is_group ? conv.avatar_v : conv.other_user?.avatar_v} size={52}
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
