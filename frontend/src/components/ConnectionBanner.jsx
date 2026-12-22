import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { useApp } from '../state/AppContext'
import './ConnectionBanner.css'

// Bandeau « reconnexion… » : n'apparaît qu'après 1,5 s de coupure pour ne pas clignoter à chaque micro-coupure.
export default function ConnectionBanner() {
  const { connected, outbox } = useApp()
  const [online, setOnline] = useState(() => navigator.onLine)
  const [late, setLate] = useState(false)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const down = !connected || !online
  useEffect(() => {
    if (!down) { setLate(false); return }
    const t = setTimeout(() => setLate(true), 1500)
    return () => clearTimeout(t)
  }, [down])

  if (!down || !late) return null
  const waiting = outbox.length
  return (
    <div className="connection-banner glass-thick" role="status">
      <WifiOff size={15} />
      <span>{online ? 'Reconnexion…' : 'Hors ligne'}{waiting > 0 && ` · ${waiting} message${waiting > 1 ? 's' : ''} en attente`}</span>
    </div>
  )
}
