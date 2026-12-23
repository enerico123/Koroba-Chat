// Enregistrement d'un message vocal avec le micro de l'appareil.
export const MAX_VOICE_MS = 5 * 60 * 1000
export const MIN_VOICE_MS = 700
const SAMPLE_MS = 50
const BARS = 40

export const canRecordVoice = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder)

// AAC en MP4 d'abord : lu partout, iPhone compris. Sinon Opus (lu par les iPhone depuis iOS 17.4).
const pickType = () =>
  ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm']
    .find((t) => MediaRecorder.isTypeSupported?.(t)) || ''

const explain = (err) => {
  if (err.name === 'NotAllowedError' || err.name === 'SecurityError') return "Micro refusé. Autorise-le dans les réglages de ton appareil pour envoyer des vocaux."
  if (err.name === 'NotFoundError') return 'Aucun micro trouvé'
  if (err.name === 'NotReadableError') return 'Le micro est déjà utilisé par une autre appli'
  return "Impossible d'utiliser le micro"
}

// Résume les volumes mesurés en 40 barres (0 à 100), la plus forte à 100
export const toPeaks = (levels, bars = BARS) => {
  if (levels.length === 0) return Array(bars).fill(8)
  const max = Math.max(...levels, 0.02)
  return Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * levels.length) / bars)
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / bars))
    return Math.round((Math.max(...levels.slice(from, to)) / max) * 100)
  })
}

// À appeler directement dans le clic (iOS l'exige pour le son). Renvoie tout de suite la session :
//   started : promesse, tenue quand le micro tourne (rejetée avec un message lisible)
//   levels  : volumes mesurés, de 0 à 1, un toutes les 50 ms
//   elapsed(), finish() → { blob, duration, peaks }, cancel(), onEnded : arrêt subi (durée max, appel entrant…)
export const recordVoice = () => {
  const session = { levels: [], onEnded: null }
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  const ctx = AudioCtx ? new AudioCtx() : null
  let stream = null
  let recorder = null
  let timer = null
  let startedAt = 0
  let duration = 0
  let cancelled = false
  let stopped
  const result = new Promise((resolve) => { stopped = resolve })

  // Le micro est rendu dès la fin : le voyant s'éteint, et l'iPhone remet le son sur le haut-parleur
  const release = () => {
    clearInterval(timer)
    stream?.getTracks().forEach((t) => { t.onended = null; t.stop() })
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
  }
  const stop = () => {
    if (!recorder || recorder.state === 'inactive') return
    duration = Math.min(performance.now() - startedAt, MAX_VOICE_MS)
    recorder.stop()
  }

  session.started = (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      if (cancelled) return release()
      const mimeType = pickType()
      recorder = new MediaRecorder(stream, { ...(mimeType && { mimeType }), audioBitsPerSecond: 48000 })
      const chunks = []
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
      recorder.onstop = () => {
        if (!duration) duration = Math.min(performance.now() - startedAt, MAX_VOICE_MS) // arrêté par le système
        release()
        stopped({ blob: new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/mp4' }), duration: Math.round(duration), peaks: toPeaks(session.levels) })
        session.onEnded?.()
      }
      recorder.start()
      startedAt = performance.now()
      stream.getTracks().forEach((t) => { t.onended = stop })

      let analyser = null
      if (ctx) {
        ctx.resume().catch(() => {})
        analyser = ctx.createAnalyser()
        analyser.fftSize = 1024
        ctx.createMediaStreamSource(stream).connect(analyser)
      }
      const buffer = new Uint8Array(1024)
      timer = setInterval(() => {
        if (analyser) {
          analyser.getByteTimeDomainData(buffer)
          let sum = 0
          for (const v of buffer) sum += ((v - 128) / 128) ** 2
          session.levels.push(Math.min(Math.sqrt(sum / buffer.length) * 3.5, 1))
        }
        if (performance.now() - startedAt >= MAX_VOICE_MS) stop()
      }, SAMPLE_MS)
    } catch (err) {
      release()
      throw new Error(explain(err))
    }
  })()

  session.elapsed = () => duration || (startedAt ? Math.min(performance.now() - startedAt, MAX_VOICE_MS) : 0)
  session.finish = () => { stop(); return result }
  session.cancel = () => {
    cancelled = true
    session.onEnded = null
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    release()
  }
  return session
}
