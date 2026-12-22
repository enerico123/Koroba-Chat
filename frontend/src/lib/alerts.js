// Réglages d'alerte (par appareil) et petit "ding" sans fichier audio.
const KEY = 'koroba.sound'

export const soundEnabled = () => localStorage.getItem(KEY) !== 'off'
export const setSoundEnabled = (on) => localStorage.setItem(KEY, on ? 'on' : 'off')

let ctx = null
export const playDing = () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = ctx || new AC()
    if (ctx.state === 'suspended') ctx.resume()
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, t)
    osc.frequency.setValueAtTime(1320, t + 0.08)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.15, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.32)
  } catch { /* pas de son possible : pas grave */ }
}
