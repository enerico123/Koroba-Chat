import { useEffect, useState } from 'react'
import { avatarColor, initials } from '../lib/avatar'
import { createBlobCache } from '../lib/blobUrl'
import { useApp } from '../state/AppContext'
import './Avatar.css'

// Les images demandent la connexion : on les télécharge avec le jeton, puis on les garde (une par user et par version).
const cache = createBlobCache()

// kind : 'users' (photo de profil) ou 'conversations' (photo de groupe)
const keyOf = (kind, id, version) => (id && version ? `${kind}:${id}:${version}` : null)

// Avatar rond : photo si l'utilisateur en a une (userId + version), sinon initiales sur une couleur propre au pseudo.
// La version vient de l'API ; une mise à jour reçue en direct (socket) prend le dessus.
export default function Avatar({ name, userId, convId, version, size = 40, online }) {
  const { api, avatarVersions } = useApp()
  // Photo de profil : une mise à jour reçue en direct prime ; photo de groupe : la version vient de la liste des conversations
  const live = userId !== undefined && avatarVersions[userId] !== undefined ? avatarVersions[userId] : version
  const [kind, id] = convId ? ['conversations', convId] : ['users', userId]
  const key = keyOf(kind, id, live)
  const [, refresh] = useState(0)

  useEffect(() => {
    if (!key || cache.peek(key)) return
    let alive = true
    cache.load(key, () => api.blob(`/${kind}/${id}/avatar?v=${live}`)).then(() => alive && refresh((n) => n + 1)).catch(() => {})
    return () => { alive = false }
  }, [api, key, kind, id, live])
  const url = key && cache.peek(key)

  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {url
        ? <img src={url} alt="" draggable={false} />
        : <span className="avatar-fallback" style={{ backgroundColor: avatarColor(name) }}>{initials(name)}</span>}
      {online !== undefined && <span className={`avatar-dot ${online ? 'on' : ''}`} />}
    </span>
  )
}
