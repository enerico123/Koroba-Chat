import { useEffect, useRef } from 'react'
import { MOBILE_QUERY } from './useMediaQuery'

// Feuille du bas (téléphone) : on la tire vers le bas par sa poignée pour la fermer.
export const useSheetDrag = (sheetRef, handleRef, onClose) => {
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const sheet = sheetRef.current
    const handle = handleRef.current
    if (!sheet || !handle) return
    let start = null

    const down = (e) => {
      if (e.touches.length !== 1 || !window.matchMedia(MOBILE_QUERY).matches) return
      start = { y: e.touches[0].clientY, t: performance.now(), dy: 0 }
      sheet.style.transition = 'none'
    }
    const move = (e) => {
      if (!start) return
      start.dy = Math.max(0, e.touches[0].clientY - start.y)
      sheet.style.transform = `translateY(${start.dy}px)`
    }
    const up = () => {
      if (!start) return
      const { dy, t } = start
      start = null
      const speed = dy / (performance.now() - t)
      if (dy > 110 || (dy > 24 && speed > 0.55)) return close.current()
      sheet.style.transition = 'transform 0.35s cubic-bezier(0.32, 0.72, 0, 1)'
      sheet.style.transform = ''
    }
    handle.addEventListener('touchstart', down, { passive: true })
    handle.addEventListener('touchmove', move, { passive: true })
    handle.addEventListener('touchend', up)
    handle.addEventListener('touchcancel', up)
    return () => {
      handle.removeEventListener('touchstart', down)
      handle.removeEventListener('touchmove', move)
      handle.removeEventListener('touchend', up)
      handle.removeEventListener('touchcancel', up)
    }
  }, [sheetRef, handleRef])
}
