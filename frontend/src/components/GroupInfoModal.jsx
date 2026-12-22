import { useEffect, useRef, useState } from 'react'
import { Camera, LogOut, ShieldCheck, ShieldOff, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { photoToAvatar } from '../lib/image'
import { useApp } from '../state/AppContext'
import { formatLastSeen } from '../lib/format'
import { useNow } from '../hooks/useNow'
import Modal from './Modal'
import Avatar from './Avatar'
import ConfirmModal from './ConfirmModal'
import AddMemberModal from './AddMemberModal'
import './GroupInfoModal.css'

// Infos d'un groupe : nom, membres, rôles. Les admins gèrent les membres ; tout le monde peut quitter.
export default function GroupInfoModal({ conversation, onClose }) {
  const { api, me, presence, updateTick, setActiveId, reload } = useApp()
  const now = useNow()
  const [members, setMembers] = useState(null)
  const [name, setName] = useState(conversation.name || '')
  const [error, setError] = useState(null)
  const [confirm, setConfirm] = useState(null) // { kind, member }
  const [showAdd, setShowAdd] = useState(false)
  const isAdmin = conversation.is_admin
  const photoInput = useRef(null)
  const [photoBusy, setPhotoBusy] = useState(false)

  useEffect(() => {
    api.get(`/conversations/${conversation.id}/members`)
      .then(setMembers)
      .catch((err) => setError(err.message))
  }, [api, conversation.id, updateTick])

  const act = async (fn) => {
    setError(null)
    try { await fn() } catch (err) { setError(err.message) }
  }

  // Photo du groupe (admins) : recadrée en carré et réduite avant l'envoi ; la liste se met à jour via conversation_updated
  const choosePhoto = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoBusy(true)
    setError(null)
    try {
      await api.put(`/conversations/${conversation.id}/avatar`, await photoToAvatar(file), { raw: 'image/jpeg' })
      await reload()
    } catch (err) { setError(err.message) }
    setPhotoBusy(false)
  }
  const removePhoto = async () => {
    setPhotoBusy(true)
    setError(null)
    try { await api.delete(`/conversations/${conversation.id}/avatar`); await reload() } catch (err) { setError(err.message) }
    setPhotoBusy(false)
  }

  const rename = (e) => {
    e.preventDefault()
    if (!name.trim() || name.trim() === conversation.name) return
    act(() => api.patch(`/conversations/${conversation.id}`, { name: name.trim() }))
  }

  const status = (m) => {
    if (m.id === me.id || presence.online.has(m.id)) return 'en ligne'
    return `vu ${formatLastSeen(presence.lastSeen[m.id] || m.last_seen, now)}`
  }

  return (
    <Modal title="Infos du groupe" onClose={onClose} width={460}>
      <div className="group-photo">
        <Avatar name={conversation.name || 'Groupe'} convId={conversation.id} version={conversation.avatar_v} size={96} />
        {isAdmin && (
          <>
            <input ref={photoInput} type="file" accept="image/*" hidden onChange={choosePhoto} />
            <div className="group-photo-actions">
              <button className="btn" onClick={() => photoInput.current.click()} disabled={photoBusy}>
                <Camera size={16} /> {conversation.avatar_v ? 'Changer la photo' : 'Ajouter une photo'}
              </button>
              {conversation.avatar_v && (
                <button className="btn btn-danger" onClick={removePhoto} disabled={photoBusy}><Trash2 size={16} /> Retirer</button>
              )}
            </div>
          </>
        )}
      </div>
      {isAdmin ? (
        <form className="modal-row" onSubmit={rename}>
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label="Nom du groupe" />
          <button className="btn" disabled={!name.trim() || name.trim() === conversation.name}>Renommer</button>
        </form>
      ) : (
        <h4 className="group-name">{conversation.name}</h4>
      )}

      <div className="members-head">
        <span className="muted">{members ? `${members.length} membres` : 'Membres'}</span>
        {isAdmin && (
          <button className="btn btn-ghost" onClick={() => setShowAdd(true)}><UserPlus size={16} /> Ajouter</button>
        )}
      </div>

      <div className="members">
        {(members || []).map((m) => (
          <div key={m.id} className="member-row">
            <Avatar name={m.username} userId={m.id} version={m.avatar_v} size={38} online={m.id === me.id || presence.online.has(m.id)} />
            <div className="member-main">
              <span className="member-name">
                {m.username}{m.id === me.id && <span className="muted"> (vous)</span>}
                {m.is_creator ? <span className="tag">Créateur</span> : m.is_admin && <span className="tag">Admin</span>}
              </span>
              <span className="member-status muted">{status(m)}</span>
            </div>
            {isAdmin && m.id !== me.id && (
              <div className="member-actions">
                <button className="icon-btn" title={m.is_admin ? "Retirer les droits d'admin" : 'Nommer admin'}
                        aria-label={m.is_admin ? "Retirer les droits d'admin" : 'Nommer admin'}
                        onClick={() => act(() => api.put(`/conversations/${conversation.id}/members/${m.id}`, { is_admin: !m.is_admin }))}>
                  {m.is_admin ? <ShieldOff size={17} /> : <ShieldCheck size={17} />}
                </button>
                {!m.is_admin && (
                  <button className="icon-btn" title="Retirer du groupe" aria-label="Retirer du groupe"
                          onClick={() => setConfirm({ kind: 'remove', member: m })}>
                    <UserMinus size={17} />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {error && <p className="error-text">{error}</p>}

      <button className="btn btn-danger" onClick={() => setConfirm({ kind: 'leave' })}>
        <LogOut size={16} /> Quitter le groupe
      </button>

      {confirm?.kind === 'remove' && (
        <ConfirmModal title="Retirer du groupe" danger confirmLabel="Retirer"
                      message={`Retirer ${confirm.member.username} du groupe ?`}
                      onClose={() => setConfirm(null)}
                      onConfirm={() => api.delete(`/conversations/${conversation.id}/members/${confirm.member.id}`)} />
      )}
      {confirm?.kind === 'leave' && (
        <ConfirmModal title="Quitter le groupe" danger confirmLabel="Quitter"
                      message="Tu ne verras plus les messages de ce groupe. Un admin devra t'y ajouter à nouveau."
                      onClose={() => setConfirm(null)}
                      onConfirm={async () => {
                        await api.post(`/conversations/${conversation.id}/leave`, {})
                        setActiveId(null)
                        await reload()
                        onClose()
                      }} />
      )}
      {showAdd && <AddMemberModal conversation={conversation} onClose={() => setShowAdd(false)} />}
    </Modal>
  )
}
