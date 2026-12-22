import { useRef } from 'react'

const TRIGGER = 56

// Glisser un message vers la droite pour y répondre (écran tactile). Le déplacement est écrit directement dans
// le style de la ligne (--swipe) : pas de rendu React pendant le geste.
export const useSwipeReply = (onReply, enabled) => {
  const g = useRef(null)

  const set = (el, dx) => {
    el.style.setProperty('--swipe', `${dx}px`)
    el.style.setProperty('--swipe-p', Math.min(dx / TRIGGER, 1))
  }
  const onTouchStart = (e) => {
    const t = e.touches[0]
    g.current = null
    // Une fenêtre ouverte depuis le message (feuille, photo) lui fait remonter ses gestes : on les ignore
    if (!enabled || !e.currentTarget.contains(e.target) || e.touches.length !== 1 || t.clientX < 28) return // bord gauche : geste « retour » d'iOS
    g.current = { x: t.clientX, y: t.clientY, el: e.currentTarget, on: false, dx: 0 }
  }
  const onTouchMove = (e) => {
    const s = g.current
    if (!s) return
    const dx = e.touches[0].clientX - s.x
    const dy = Math.abs(e.touches[0].clientY - s.y)
    if (!s.on) {
      if (dy > 10 || dx < -10) { g.current = null; return }
      if (dx < 12 || dx < dy * 1.5) return
      s.on = true
      s.el.classList.add('swiping')
    }
    const pulled = Math.max(0, dx - 12)
    const next = pulled < TRIGGER ? pulled : TRIGGER + (pulled - TRIGGER) * 0.2 // résistance au-delà du seuil
    if (s.dx < TRIGGER && next >= TRIGGER) navigator.vibrate?.(8)
    s.dx = next
    set(s.el, next)
  }
  const finish = (reply) => {
    const s = g.current
    g.current = null
    if (!s?.on) return
    s.el.classList.remove('swiping')
    set(s.el, 0)
    if (reply && s.dx >= TRIGGER) onReply()
  }
  return { onTouchStart, onTouchMove, onTouchEnd: () => finish(true), onTouchCancel: () => finish(false) }
}
