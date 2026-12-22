import { useEffect, useState } from 'react'
import { avatarColor, initials } from '../lib/avatar'
import { useApp } from '../state/AppContext'
import './Avatar.css'

// Les images demandent la connexion : on les télécharge avec le jeton, puis on les garde (une par user et par version).
const cache = new Map() // "id:version" → Promise<url>

// kind : 'users' (photo de profil) ou 'conversations' (photo de groupe)
const loadAvatar = (api, kind, id, version) => {
  const key = `${kind}:${id}:${version}`
  if (!cache.has(key)) {
    const p = api.blob(`/${kind}/${id}/avatar?v=${version}`).then((b) => URL.createObjectURL(b))
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return cache.get(key)
}

// Avatar rond : photo si l'utilisateur en a une (userId + version), sinon initiales sur une couleur propre au pseudo.
// La version vient de l'API ; une mise à jour reçue en direct (socket) prend le dessus.
export default function Avatar({ name, userId, convId, version, size = 40, online }) {
  const { api, avatarVersions } = useApp()
  // Photo de profil : une mise à jour reçue en direct prime ; photo de groupe : la version vient de la liste des conversations
  const live = userId !== undefined && avatarVersions[userId] !== undefined ? avatarVersions[userId] : version
  const [url, setUrl] = useState(null)

  useEffect(() => {
    let alive = true
    setUrl(null)
    const [kind, id] = convId ? ['conversations', convId] : ['users', userId]
    if (id && live) loadAvatar(api, kind, id, live).then((u) => alive && setUrl(u)).catch(() => {})
    return () => { alive = false }
  }, [api, userId, convId, live])

  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {url
        ? <img src={url} alt="" draggable={false} />
        : <span className="avatar-fallback" style={{ background: avatarColor(name) }}>{initials(name)}</span>}
      {online !== undefined && <span className={`avatar-dot ${online ? 'on' : ''}`} />}
    </span>
  )
}
