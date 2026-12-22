import { avatarColor, initials } from '../lib/avatar'
import './Avatar.css'

// Avatar rond : image si fournie, sinon initiales sur une couleur propre au pseudo.
export default function Avatar({ name, src, size = 40, online }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {src
        ? <img src={src} alt="" draggable={false} />
        : <span className="avatar-fallback" style={{ background: avatarColor(name) }}>{initials(name)}</span>}
      {online !== undefined && <span className={`avatar-dot ${online ? 'on' : ''}`} />}
    </span>
  )
}
