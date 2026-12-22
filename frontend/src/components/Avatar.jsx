import { useEffect, useState } from 'react'
import { avatarColor, initials } from '../lib/avatar'
import { useApp } from '../state/AppContext'
import './Avatar.css'

// Les images demandent la connexion : on les télécharge avec le jeton, puis on les garde (une par user et par version).
const cache = new Map() // "id:version" → Promise<url>

const loadAvatar = (api, userId, version) => {
  const key = `${userId}:${version}`
  if (!cache.has(key)) {
    const p = api.blob(`/users/${userId}/avatar?v=${version}`).then((b) => URL.createObjectURL(b))
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return cache.get(key)
}

// Avatar rond : photo si l'utilisateur en a une (userId + version), sinon initiales sur une couleur propre au pseudo.
// La version vient de l'API ; une mise à jour reçue en direct (socket) prend le dessus.
export default function Avatar({ name, userId, version, size = 40, online }) {
  const { api, avatarVersions } = useApp()
  const live = userId !== undefined && avatarVersions[userId] !== undefined ? avatarVersions[userId] : version
  const [url, setUrl] = useState(null)

  useEffect(() => {
    let alive = true
    setUrl(null)
    if (userId && live) loadAvatar(api, userId, live).then((u) => alive && setUrl(u)).catch(() => {})
    return () => { alive = false }
  }, [api, userId, live])

  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {url
        ? <img src={url} alt="" draggable={false} />
        : <span className="avatar-fallback" style={{ background: avatarColor(name) }}>{initials(name)}</span>}
      {online !== undefined && <span className={`avatar-dot ${online ? 'on' : ''}`} />}
    </span>
  )
}
