import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bell, BellOff, ChevronLeft, MessageCircle, Search } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { typingLabel } from '../hooks/useTyping'
import { useNow } from '../hooks/useNow'
import { convTitle } from '../lib/conversation'
import { formatLastSeen } from '../lib/format'
import { useMessages } from '../hooks/useMessages'
import { useMobileNavigation } from '../hooks/useMobileNavigation'
import Avatar from './Avatar'
import MessageList from './MessageList'
import Composer from './Composer'
import GroupInfoModal from './GroupInfoModal'
import ConfirmModal from './ConfirmModal'
import SearchPanel from './SearchPanel'
import './Chat.css'

export default function Chat() {
  const { active, me, presence, typingNames, sendTyping, focusTarget, clearFocusTarget, setMuted, blockedIds, unblock } = useApp()
  const [showInfo, setShowInfo] = useState(false)
  const now = useNow()
  const goBack = useMobileNavigation()
  const {
    messages, hasMoreBefore, hasMoreAfter, loading, loadingOlder, loadingNewer,
    loadOlder, loadNewer, loadLatest, loadAround, send, edit, remove, react
  } = useMessages(active?.id)
  const [showSearch, setShowSearch] = useState(false)
  const [focus, setFocus] = useState(null) // { id } : message vers lequel défiler une fois chargé
  const [replyTo, setReplyTo] = useState(null)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)

  // Changer de conversation abandonne la réponse / modification en cours
  useEffect(() => { setReplyTo(null); setEditing(null); setDeleting(null); setFocus(null) }, [active?.id])

  // Aller à un message (citation ou résultat de recherche) : on charge la fenêtre autour de lui
  const goToMessage = useCallback(async (messageId) => {
    if (await loadAround(messageId)) setFocus({ id: messageId })
  }, [loadAround])

  // Clic sur un résultat de recherche : la conversation s'est ouverte, on saute au message
  useEffect(() => {
    if (!focusTarget || active?.id !== focusTarget.conversationId) return
    const { messageId } = focusTarget
    clearFocusTarget()
    goToMessage(messageId)
  }, [focusTarget, active?.id, clearFocusTarget, goToMessage])
  // Position de lecture au moment où on ouvre la conversation (le séparateur ne bouge plus ensuite)
  const unreadAfterId = useMemo(() => (active?.unread_count > 0 ? active.last_read_message_id : null), [active?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const startReply = useCallback((message) => { setEditing(null); setReplyTo(message) }, [])
  const startEdit = useCallback((message) => { setReplyTo(null); setEditing(message) }, [])
  const onReact = useCallback((message, emoji) => react(message.id, emoji), [react])
  const cancelContext = useCallback(() => { setReplyTo(null); setEditing(null) }, [])
  const editLast = useCallback(() => {
    const mine = [...messages].reverse().find(m => m.sender_id === me.id && m.type === 'text' && !m.gif && !m.voice && !m.is_deleted && !m.local)
    if (mine) startEdit(mine)
  }, [messages, me.id, startEdit])

  // Hauteur de la zone de saisie (elle grandit avec le texte) : la liste défile dessous et s'arrête juste au-dessus
  const chat = useRef(null)
  const foot = useRef(null)
  useLayoutEffect(() => {
    if (!foot.current) return
    const measure = () => chat.current?.style.setProperty('--foot-h', `${foot.current?.offsetHeight || 0}px`)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(foot.current)
    return () => ro.disconnect()
  }, [active?.id])

  if (!active) {
    return (
      <div className="chat-empty">
        <span className="chat-empty-icon glass"><MessageCircle size={34} /></span>
        <strong>Tes discussions sont ici</strong>
        <p className="muted">Choisis-en une dans la liste, ou commences-en une nouvelle.</p>
      </div>
    )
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
      : formatLastSeen(presence.lastSeen[other.id] || other.last_seen, now)
  }

  return (
    <section className={`chat ${showSearch ? 'searching' : ''}`} ref={chat}>
      <header className="chat-header">
        <button className="icon-btn chat-back glass" onClick={goBack} aria-label="Retour aux discussions">
          <ChevronLeft size={26} />
        </button>
        <button className="chat-title-btn glass" onClick={() => active.is_group && setShowInfo(true)} disabled={!active.is_group}
                aria-label={active.is_group ? 'Infos du groupe' : undefined}>
          <Avatar name={convTitle(active)} userId={other?.id} convId={active.is_group ? active.id : undefined}
                  version={active.is_group ? active.avatar_v : other?.avatar_v} size={38} online={other ? presence.online.has(other.id) : undefined} />
          <div className="chat-title">
            <h2>{convTitle(active)}</h2>
            {(typing || subtitle) && <span className={`chat-sub ${typing ? 'typing' : ''}`}>{typing || subtitle}</span>}
          </div>
        </button>
        <div className="chat-tools glass">
        <button className="icon-btn" onClick={() => setShowSearch(o => !o)} aria-label="Rechercher" title="Rechercher dans les messages">
          <Search size={19} />
        </button>
        <button className="icon-btn" onClick={() => setMuted(active.id, !active.muted)}
                aria-label={active.muted ? 'Réactiver les notifications' : 'Couper les notifications'}
                title={active.muted ? 'Réactiver les notifications' : 'Couper les notifications de cette discussion'}>
          {active.muted ? <BellOff size={19} /> : <Bell size={19} />}
        </button>
        </div>
      </header>

      <MessageList key={`list-${active.id}`} messages={messages} meId={me.id} isGroup={!!active.is_group} loading={loading}
                   unreadAfterId={unreadAfterId}
                   hasMoreBefore={hasMoreBefore} hasMoreAfter={hasMoreAfter} loadingOlder={loadingOlder} loadingNewer={loadingNewer}
                   onLoadOlder={loadOlder} onLoadNewer={loadNewer} onJumpToLatest={loadLatest} onJumpTo={goToMessage}
                   typing={!!typing} focus={focus} onFocusDone={() => setFocus(null)}
                   canDelete={(m) => m.sender_id === me.id || (active.is_group && active.is_admin)}
                   onReply={startReply} onEdit={startEdit} onDelete={setDeleting}
                   onReact={onReact} />
      <div className="chat-foot" ref={foot}>
      {!active.is_group && other && blockedIds.has(other.id) ? (
        <div className="blocked-bar glass">
          <span>Tu as bloqué {other.username}.</span>
          <button className="btn" onClick={() => unblock(other.id)}>Débloquer</button>
        </div>
      ) : (
      <Composer key={`composer-${active.id}`} replyTo={replyTo} editing={editing} onCancelContext={cancelContext} onEditLast={editLast}
                conversationId={active.id}
                onSend={async (text, media) => {
                  const result = await send(text, replyTo, media)
                  if (result.ok) setReplyTo(null)
                  return result
                }}
                onSaveEdit={async (text) => {
                  const result = await edit(editing.id, text)
                  if (result.ok) setEditing(null)
                  return result
                }}
                onTyping={(isTyping) => sendTyping(active.id, isTyping)} />
      )}
      </div>

      {deleting && (
        <ConfirmModal title="Supprimer le message" danger confirmLabel="Supprimer"
                      message={deleting.sender_id === me.id
                        ? 'Ce message sera supprimé pour tout le monde. Cette action est définitive.'
                        : `Supprimer le message de ${deleting.username} pour tout le monde ?`}
                      onClose={() => setDeleting(null)} onConfirm={() => remove(deleting.id)} />
      )}

      {showSearch && <SearchPanel key={`search-${active.id}`} conversation={active} onClose={() => setShowSearch(false)} />}
      {showInfo && <GroupInfoModal conversation={active} onClose={() => setShowInfo(false)} />}
    </section>
  )
}
