// Lecteur unique des messages vocaux : un seul son à la fois, qui continue quand on fait défiler la discussion.
import { useSyncExternalStore } from 'react'

const RATES = [1, 1.5, 2]
let audio = null
let frame = 0
let pendingSeek = null
let state = { id: null, playing: false, time: 0, rate: 1, error: false } // time en ms
let duration = 0 // connue du serveur : celle du fichier est souvent absente (enregistrement en direct)
const listeners = new Set()

const set = (changes) => { state = { ...state, ...changes }; listeners.forEach((fn) => fn()) }

const tick = () => {
  cancelAnimationFrame(frame)
  if (!state.playing) return
  const time = Math.min(audio.currentTime * 1000, duration)
  if (Math.abs(time - state.time) > 30) set({ time })
  frame = requestAnimationFrame(tick)
}

const applySeek = () => {
  if (pendingSeek === null || audio.readyState < 1) return
  audio.currentTime = pendingSeek / 1000
  pendingSeek = null
}

const getAudio = () => {
  if (audio) return audio
  audio = new Audio()
  audio.preload = 'auto'
  audio.addEventListener('loadedmetadata', applySeek)
  audio.addEventListener('playing', () => { set({ playing: true, error: false }); tick() })
  audio.addEventListener('pause', () => set({ playing: false }))
  audio.addEventListener('ended', () => { set({ playing: false, time: 0 }); pendingSeek = 0; applySeek() })
  audio.addEventListener('error', () => { if (state.id !== null) set({ playing: false, error: true }) })
  return audio
}

const open = (voice, url) => {
  if (state.id === voice.id && !state.error) return
  const a = getAudio()
  pendingSeek = null
  duration = voice.duration
  a.src = url
  a.defaultPlaybackRate = a.playbackRate = state.rate
  set({ id: voice.id, playing: false, time: 0, error: false })
}

const play = () => {
  getAudio().play().catch((err) => {
    if (err.name === 'NotSupportedError') set({ playing: false, error: true })
    else if (err.name !== 'AbortError') set({ playing: false })
  })
}

export const voicePlayer = {
  toggle: (voice, url) => {
    if (state.id === voice.id && state.playing) return audio.pause()
    open(voice, url)
    play()
  },
  seek: (voice, url, ms) => {
    open(voice, url)
    const time = Math.min(Math.max(ms, 0), Math.max(duration - 50, 0))
    pendingSeek = time
    applySeek()
    set({ time })
  },
  nextRate: () => {
    const rate = RATES[(RATES.indexOf(state.rate) + 1) % RATES.length]
    if (audio) audio.defaultPlaybackRate = audio.playbackRate = rate
    set({ rate })
  },
  pause: () => audio?.pause(),
  // Vocal retiré de l'écran (discussion quittée, message supprimé) : on arrête
  stop: (id) => {
    if (state.id !== id) return
    audio.pause()
    set({ id: null, playing: false, time: 0, error: false })
  }
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
const IDLE = { playing: false, time: 0, rate: 1, error: false, active: false }
let snapshot = null

// État du lecteur pour CE vocal ; les autres ne se redessinent pas pendant la lecture
export const useVoicePlayer = (id) => useSyncExternalStore(subscribe, () => {
  if (state.id !== id) return IDLE
  if (snapshot?.from !== state) snapshot = { from: state, value: { ...state, active: true } }
  return snapshot.value
})
