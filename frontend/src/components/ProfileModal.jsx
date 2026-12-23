import { useRef, useState } from 'react'
import { Camera, ChevronRight, LogOut, Trash2 } from 'lucide-react'
import Modal from './Modal'
import Avatar from './Avatar'
import AvatarCropper from './AvatarCropper'
import { useApp } from '../state/AppContext'
import { openForCrop } from '../lib/image'
import ThemeSwitch from './ThemeSwitch'
import LegalLinks from './LegalLinks'
import './ProfileModal.css'

export default function ProfileModal({ onClose }) {
  const { api, me, setMe, avatarVersions, setAvatarVersion, refreshToken, onLogout, blocked, unblock } = useApp()
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const version = avatarVersions[me.id] !== undefined ? avatarVersions[me.id] : me.avatar_v

  // Photo choisie, en cours de recadrage
  const [cropping, setCropping] = useState(null)

  // Pseudo
  const [username, setUsername] = useState(me.username || '')
  const [nameMsg, setNameMsg] = useState(null) // { ok, text }
  const [nameBusy, setNameBusy] = useState(false)

  // Mot de passe
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pwMsg, setPwMsg] = useState(null)
  const [pwBusy, setPwBusy] = useState(false)
  const [pwOpen, setPwOpen] = useState(false)
  const needsCurrent = me.password_set !== 0 // un compte créé via Google peut choisir un mot de passe sans l'ancien

  // Suppression du compte (confirmée par le mot de passe, ou par le pseudo pour un compte Google sans mot de passe)
  const [delOpen, setDelOpen] = useState(false)
  const [delValue, setDelValue] = useState('')
  const [delBusy, setDelBusy] = useState(false)
  const [delError, setDelError] = useState(null)
  const deleteAccount = async (e) => {
    e.preventDefault()
    if (delBusy) return
    setDelBusy(true)
    setDelError(null)
    try {
      await api.post('/users/me/delete', needsCurrent ? { password: delValue } : { confirm: delValue })
      window.dispatchEvent(new CustomEvent('koroba:notice', { detail: { type: 'ok', text: 'Ton compte a été supprimé.' } }))
      onLogout()
    } catch (err) {
      setDelError(err.message)
      setDelBusy(false)
    }
  }

  const choose = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = '' // permet de rechoisir la même photo
    if (!file) return
    setBusy(true)
    setError(null)
    try {
      setCropping(await openForCrop(file))
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  const savePhoto = async (blob) => {
    const { avatar_v } = await api.put('/users/me/avatar', blob, { raw: 'image/jpeg' })
    setMe((m) => ({ ...m, avatar_v }))
    setAvatarVersion(me.id, avatar_v)
    setCropping(null)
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

  const saveName = async (e) => {
    e.preventDefault()
    const value = username.trim()
    if (!value || value === me.username) return
    setNameBusy(true)
    setNameMsg(null)
    try {
      await api.put(`/users/${me.id}`, { username: value })
      setMe((m) => ({ ...m, username: value }))
      setNameMsg({ ok: true, text: 'Pseudo modifié' })
    } catch (err) {
      setNameMsg({ ok: false, text: err.message })
    }
    setNameBusy(false)
  }

  const savePassword = async (e) => {
    e.preventDefault()
    setPwMsg(null)
    if (next !== confirm) return setPwMsg({ ok: false, text: 'Les deux mots de passe sont différents' })
    setPwBusy(true)
    try {
      const { token } = await api.post('/users/me/password', { currentPassword: current, newPassword: next })
      setCurrent(''); setNext(''); setConfirm('')
      setMe((m) => ({ ...m, password_set: 1 }))
      setPwMsg({ ok: true, text: 'Mot de passe modifié. Tes autres appareils ont été déconnectés.' })
      refreshToken?.(token) // cet appareil reste connecté avec le nouveau jeton
    } catch (err) {
      setPwMsg({ ok: false, text: err.message })
    }
    setPwBusy(false)
  }

  return (
    <Modal title="Mon profil" onClose={onClose} width={400}>
      <div className="profile-top">
        <Avatar name={me.username || '?'} userId={me.id} version={version} size={112} />
        <strong>{me.username}</strong>
        {me.email && <span className="muted small">{me.email}</span>}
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
      {error && <p className="error-text">{error}</p>}

      <section className="profile-section card">
        <h4>Apparence</h4>
        <ThemeSwitch />
      </section>

      <form className="profile-section card" onSubmit={saveName}>
        <h4>Pseudo</h4>
        <div className="modal-row">
          <input value={username} maxLength={15} autoComplete="off" autoCapitalize="off" spellCheck={false}
                 onChange={(e) => { setUsername(e.target.value); setNameMsg(null) }} aria-label="Pseudo" />
          <button className="btn" disabled={nameBusy || username.trim().length < 2 || username.trim() === me.username}>Enregistrer</button>
        </div>
        {nameMsg && <p className={nameMsg.ok ? 'ok-text' : 'error-text'}>{nameMsg.text}</p>}
      </form>

      <form className="profile-section card" onSubmit={savePassword}>
        <button type="button" className={`profile-row ${pwOpen ? 'open' : ''}`} aria-expanded={pwOpen} onClick={() => setPwOpen(o => !o)}>
          <span>{needsCurrent ? 'Changer le mot de passe' : 'Choisir un mot de passe'}</span><ChevronRight size={18} />
        </button>
        {pwOpen && (<>
        {!needsCurrent && <p className="muted small">Ton compte est lié à Google. Tu peux aussi choisir un mot de passe pour te connecter sans Google.</p>}
        {needsCurrent && (
          <input type="password" placeholder="Mot de passe actuel" autoComplete="current-password" value={current}
                 onChange={(e) => { setCurrent(e.target.value); setPwMsg(null) }} required />
        )}
        <input type="password" placeholder="Nouveau mot de passe (6 caractères min.)" autoComplete="new-password" value={next}
               onChange={(e) => { setNext(e.target.value); setPwMsg(null) }} required minLength={6} />
        <input type="password" placeholder="Répète le nouveau mot de passe" autoComplete="new-password" value={confirm}
               onChange={(e) => { setConfirm(e.target.value); setPwMsg(null) }} required minLength={6} />
        <button className="btn" disabled={pwBusy}>Changer le mot de passe</button>
        {pwMsg && <p className={pwMsg.ok ? 'ok-text' : 'error-text'}>{pwMsg.text}</p>}
        <p className="muted small">Tous tes autres appareils seront déconnectés.</p>
        </>)}
      </form>

      {blocked.length > 0 && (
        <section className="profile-section card">
          <h4>Personnes bloquées</h4>
          {blocked.map((u) => (
            <div key={u.id} className="blocked-row">
              <Avatar name={u.username} userId={u.id} version={u.avatar_v} size={30} />
              <span>{u.username}</span>
              <button type="button" className="btn" onClick={() => unblock(u.id)}>Débloquer</button>
            </div>
          ))}
        </section>
      )}

      <section className="profile-end">
        <button type="button" className="btn btn-danger profile-logout" onClick={onLogout}>
          <LogOut size={16} /> Se déconnecter
        </button>
      </section>

      <section className="profile-end">
        {!delOpen ? (
          <button type="button" className="profile-delete-link" onClick={() => setDelOpen(true)}>Supprimer mon compte</button>
        ) : (
          <form className="profile-delete card" onSubmit={deleteAccount}>
            <h4>Supprimer mon compte</h4>
            <p className="small">
              C'est <strong>définitif</strong>. Tes messages et tes photos sont effacés, tu quittes tous tes groupes, et tes
              discussions privées restent chez les autres sous le nom « Ancien membre ». Ton pseudo et ton email redeviennent libres.
            </p>
            <input type={needsCurrent ? 'password' : 'text'} value={delValue} autoComplete={needsCurrent ? 'current-password' : 'off'}
                   autoCapitalize="off" spellCheck={false} required
                   placeholder={needsCurrent ? 'Ton mot de passe, pour confirmer' : `Tape ton pseudo (${me.username}) pour confirmer`}
                   onChange={(e) => { setDelValue(e.target.value); setDelError(null) }} />
            {delError && <p className="error-text">{delError}</p>}
            <button className="btn btn-danger-solid" disabled={delBusy || !delValue}>{delBusy ? '…' : 'Supprimer définitivement mon compte'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setDelOpen(false); setDelValue(''); setDelError(null) }}>Annuler</button>
          </form>
        )}
        <LegalLinks />
      </section>
      {cropping && <AvatarCropper source={cropping} onSave={savePhoto} onClose={() => setCropping(null)} />}
    </Modal>
  )
}
