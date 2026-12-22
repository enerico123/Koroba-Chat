import { useRef, useState } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import Modal from './Modal'
import Avatar from './Avatar'
import { useApp } from '../state/AppContext'
import { photoToAvatar } from '../lib/image'
import './ProfileModal.css'

export default function ProfileModal({ onClose }) {
  const { api, me, setMe, avatarVersions, setAvatarVersion } = useApp()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const version = avatarVersions[me.id] !== undefined ? avatarVersions[me.id] : me.avatar_v

  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permet de rechoisir la même photo
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      const blob = await photoToAvatar(file)
      const { avatar_v } = await api.put('/users/me/avatar', blob, { raw: 'image/jpeg' })
      setMe((m) => ({ ...m, avatar_v }))
      setAvatarVersion(me.id, avatar_v)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const remove = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.delete('/users/me/avatar')
      setMe((m) => ({ ...m, avatar_v: null }))
      setAvatarVersion(me.id, null)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <Modal title="Mon profil" onClose={onClose} width={380}>
      <div className="profile-top">
        <Avatar name={me.username || '?'} userId={me.id} version={version} size={112} />
        <strong>{me.username}</strong>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={choose} />
      <div className="profile-actions">
        <button className="btn btn-primary" onClick={() => input.current.click()} disabled={busy}>
          <Camera size={16} /> {version ? 'Changer la photo' : 'Ajouter une photo'}
        </button>
        {version && (
          <button className="btn btn-danger" onClick={remove} disabled={busy}><Trash2 size={16} /> Retirer</button>
        )}
      </div>
      <p className="muted small profile-note">La photo est recadrée en carré et réduite avant l'envoi.</p>
      {error && <p className="error-text">{error}</p>}
    </Modal>
  )
}
