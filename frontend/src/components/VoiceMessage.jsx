import { useCallback, useEffect, useState } from 'react'
import { MicOff, Pause, Play, RotateCw } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { createBlobCache } from '../lib/blobUrl'
import { formatDuration } from '../lib/format'
import { useVoicePlayer, voicePlayer } from '../lib/voicePlayer'
import './Voice.css'

const cache = createBlobCache()
// Mon propre vocal est déjà sur l'appareil : inutile de le retélécharger
export const keepVoice = (id, blob) => cache.load(id, () => Promise.resolve(blob))

const FLAT = Array(40).fill(20)

// Message vocal : lecture, forme du son (un appui avance dedans), durée et vitesse
export default function VoiceMessage({ voice }) {
  const { api } = useApp()
  const { id, duration, available } = voice
  const [url, setUrl] = useState(() => cache.peek(id))
  const [failed, setFailed] = useState(null) // 'gone' | 'network'
  const player = useVoicePlayer(id)

  const load = useCallback(() => {
    setFailed(null)
    return cache.load(id, () => api.blob(`/attachments/${id}`))
      .then(setUrl)
      .catch((err) => setFailed(err.status === 410 || err.status === 404 ? 'gone' : 'network'))
  }, [api, id])
  // Chargé d'avance : sur iPhone, la lecture doit démarrer dans l'appui, sans attendre le réseau
  useEffect(() => { if (available && !url) load() }, [available, url, load])
  useEffect(() => () => voicePlayer.stop(id), [id])

  if (!available || failed === 'gone') {
    return <div className="voice voice-gone"><MicOff size={18} /><span>Vocal indisponible</span></div>
  }

  const peaks = voice.peaks.length ? voice.peaks : FLAT
  const progress = player.time / duration
  const label = player.playing ? 'Pause' : 'Écouter le vocal'
  const seekTo = (ms) => url && voicePlayer.seek(voice, url, ms)

  return (
    <div className="voice">
      <button type="button" className="voice-play" disabled={!url && failed !== 'network'} aria-label={failed === 'network' ? 'Réessayer' : label}
              onClick={() => (failed === 'network' ? load() : voicePlayer.toggle(voice, url))}>
        {failed === 'network' ? <RotateCw size={18} /> : player.playing ? <Pause size={19} fill="currentColor" strokeWidth={0} /> : <Play size={19} fill="currentColor" strokeWidth={0} className="play-icon" />}
      </button>
      <div className="voice-main">
        <button type="button" className="voice-wave" role="slider" aria-label="Position dans le vocal" aria-valuemin={0} aria-valuemax={Math.round(duration / 1000)}
                aria-valuenow={Math.round(player.time / 1000)} aria-valuetext={formatDuration(player.time)}
                onClick={(e) => {
                  if (e.detail === 0) return // clavier : voir onKeyDown
                  const r = e.currentTarget.getBoundingClientRect()
                  seekTo(((e.clientX - r.left) / r.width) * duration)
                }}
                onKeyDown={(e) => {
                  const step = { ArrowRight: 3000, ArrowLeft: -3000 }[e.key]
                  if (step) { e.preventDefault(); seekTo(player.time + step) }
                }}>
          {peaks.map((p, i) => <i key={i} className={(i + 0.5) / peaks.length <= progress ? 'on' : ''} style={{ height: `${Math.max(p, 10)}%` }} />)}
        </button>
        <div className="voice-info">
          <span>{failed === 'network' ? 'Non chargé' : player.error ? 'Lecture impossible sur cet appareil' : formatDuration(player.active && player.time > 0 ? player.time : duration)}</span>
          {player.active && !player.error && (
            <button type="button" className="voice-rate" onClick={voicePlayer.nextRate} aria-label={`Vitesse de lecture : ${player.rate} fois`}>
              {String(player.rate).replace('.', ',')}×
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
