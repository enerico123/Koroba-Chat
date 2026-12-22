import { useCallback, useRef } from 'react'

// Appui long au doigt (≈ 0,45 s) sans bouger. Sur Android le menu contextuel du navigateur est aussi capté.
export const useLongPress = (onLongPress, { ms = 450, enabled = true } = {}) => {
  const timer = useRef(null)
  const start = useRef(null)
  const fired = useRef(false)

  const clear = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = null
  }, [])

  const onTouchStart = useCallback((e) => {
    if (!enabled || !e.currentTarget.contains(e.target) || e.touches.length !== 1) return
    fired.current = false
    start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    clear()
    timer.current = setTimeout(() => {
      fired.current = true
      navigator.vibrate?.(12)
      onLongPress()
    }, ms)
  }, [enabled, ms, onLongPress, clear])

  const onTouchMove = useCallback((e) => {
    if (!start.current || !timer.current) return
    const t = e.touches[0]
    if (Math.abs(t.clientX - start.current.x) > 10 || Math.abs(t.clientY - start.current.y) > 10) clear()
  }, [clear])

  const onContextMenu = useCallback((e) => {
    if (!enabled || !e.currentTarget.contains(e.target)) return
    e.preventDefault() // pas de menu natif : on affiche le nôtre
    if (!fired.current) onLongPress()
  }, [enabled, onLongPress])

  return { onTouchStart, onTouchMove, onTouchEnd: clear, onTouchCancel: clear, onContextMenu }
}
