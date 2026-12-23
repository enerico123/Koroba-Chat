import { useState } from 'react'
import { ImageOff } from 'lucide-react'
import GifMedia from './GifMedia'
import './Photo.css'

// GIF d'un message, chargé directement chez Giphy
export default function Gif({ gif }) {
  const [status, setStatus] = useState('loading') // loading | ok | error
  const [attempt, setAttempt] = useState(0)
  const ratio = Math.min(Math.max(gif.width / gif.height, 0.5), 2.4)

  if (status === 'error') {
    return (
      <div className="photo photo-gone" style={{ aspectRatio: ratio }}>
        <ImageOff size={22} /><span>GIF non chargé</span>
        <button className="photo-retry" onClick={() => { setAttempt(n => n + 1); setStatus('loading') }}>Réessayer</button>
      </div>
    )
  }
  return (
    <div className={`photo photo-gif ${status === 'loading' ? 'photo-loading' : ''}`} style={{ aspectRatio: ratio }}>
      <GifMedia key={attempt} mp4={gif.mp4} webp={gif.url} alt="GIF"
                onLoad={() => setStatus('ok')} onError={() => setStatus('error')} />
    </div>
  )
}
