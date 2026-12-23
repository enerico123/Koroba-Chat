import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Trash2 } from 'lucide-react'
import { useApp } from '../state/AppContext'
import { formatDuration } from '../lib/format'
import { MAX_VOICE_MS, MIN_VOICE_MS } from '../lib/voiceRecorder'
import { useIsTouch } from '../hooks/useMediaQuery'
import { keepVoice } from './VoiceMessage'
import './Voice.css'

const VISIBLE = 170 // de quoi remplir un grand écran ; ce qui dépasse à gauche est masqué

// Barre d'enregistrement, à la place du champ de saisie : jeter, durée et son en direct, envoyer.
// onDone(message d'erreur éventuel) ferme la barre ; onSend(voice) publie le vocal une fois déposé sur le serveur.
export default function VoiceBar({ session, conversationId, onSend, onDone }) {
  const { api } = useApp()
  const touch = useIsTouch()
  const [status, setStatus] = useState('starting') // starting | recording | ended (arrêt subi) | sending | error
  const [error, setError] = useState(null)
  const [, redraw] = useState(0)
  const sending = useRef(false)
  const done = useRef(onDone)
  done.current = onDone

  useEffect(() => {
    let alive = true
    session.onEnded = () => alive && setStatus((s) => (s === 'recording' ? 'ended' : s))
    session.started.then(() => alive && setStatus('recording')).catch((err) => alive && done.current(err.message))
    return () => { alive = false }
  }, [session])

  // Discussion quittée pendant l'enregistrement : on jette (sauf si l'envoi est déjà parti)
  useEffect(() => {
    const leave = () => { if (!sending.current) session.cancel() }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      setTimeout(() => { if (!mounted.current) leave() }) // le mode strict de React démonte et remonte aussitôt
    }
  }, [session])
  const mounted = useRef(false)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  useEffect(() => {
    if (status !== 'recording') return
    const t = setInterval(() => redraw((n) => n + 1), 80)
    return () => clearInterval(t)
  }, [status])

  // Ordinateur : Entrée envoie le vocal
  const sendBtn = useRef(null)
  useEffect(() => { if (status === 'recording' && !touch) sendBtn.current.focus({ preventScroll: true }) }, [status, touch])

  const send = async () => {
    if (sending.current || status === 'starting') return
    sending.current = true
    setStatus('sending')
    setError(null)
    const { blob, duration, peaks } = await session.finish()
    if (duration < MIN_VOICE_MS || blob.size === 0) return done.current('Vocal trop court : parle un peu plus longtemps')
    try {
      const voice = await api.post(`/attachments/voice?conversationId=${conversationId}&duration=${duration}&peaks=${peaks.join(',')}`, blob, { raw: blob.type || 'audio/mp4' })
      keepVoice(voice.id, blob)
      await onSend(voice)
      done.current()
    } catch (err) {
      sending.current = false
      setError(err.message)
      setStatus('error')
    }
  }

  const discard = () => { session.cancel(); done.current() }

  const elapsed = session.elapsed()
  const levels = session.levels.slice(-VISIBLE)
  const left = MAX_VOICE_MS - elapsed
  return (
    <div className="voice-bar glass" role="group" aria-label="Message vocal">
      <button type="button" className="icon-btn voice-trash" onClick={discard} disabled={status === 'sending'} aria-label="Jeter le vocal" title="Jeter"><Trash2 size={20} /></button>
      <span className={`voice-dot ${status === 'recording' ? 'live' : ''}`} aria-hidden="true" />
      <span className="voice-clock" role="timer">{formatDuration(elapsed)}</span>
      {status === 'error' ? <span className="voice-note error-text" role="alert">{error}</span>
        : status === 'starting' ? <span className="voice-note muted">Micro…</span>
        : status === 'ended' ? <span className="voice-note muted">{left <= 0 ? 'Durée maximale atteinte' : 'Enregistrement arrêté'}</span>
        : status === 'sending' ? <span className="voice-note muted">Envoi…</span>
        : left < 15000 ? <span className="voice-note muted">Encore {Math.ceil(left / 1000)} s</span>
        : (
          <span className="voice-live" aria-hidden="true">
            {levels.map((l, i) => <i key={session.levels.length - levels.length + i} style={{ height: `${Math.max(l * 100, 10)}%` }} />)}
          </span>
        )}
      <button type="button" className="send-btn on" onClick={send} disabled={status === 'starting' || status === 'sending'} ref={sendBtn}
              aria-label={status === 'error' ? "Réessayer l'envoi" : 'Envoyer le vocal'}><ArrowUp size={20} strokeWidth={2.6} /></button>
    </div>
  )
}
