import { useEffect } from 'react'
import { AlertCircle, CheckCircle2 } from 'lucide-react'
import './Notice.css'

// Petit message en haut de l'écran (ex. « Email confirmé »), qui disparaît tout seul
export default function Notice({ notice, onClose }) {
  useEffect(() => {
    const t = setTimeout(onClose, 9000)
    return () => clearTimeout(t)
  }, [notice, onClose])
  return (
    <div className={`app-notice glass-thick ${notice.type}`} role="status" onClick={onClose}>
      {notice.type === 'ok' ? <CheckCircle2 size={17} /> : <AlertCircle size={17} />}
      <span>{notice.text}</span>
    </div>
  )
}
