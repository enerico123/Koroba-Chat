import { useLayoutEffect } from 'react'

const EXIT_MS = 260

// Animation de fermeture : quand l'élément disparaît, une copie inerte (classe « closing ») joue la sortie puis s'efface.
// Marche quelle que soit la façon dont le composant est fermé.
export const useExit = (ref) => {
  useLayoutEffect(() => {
    const el = ref.current
    const born = performance.now()
    if (!el) return
    return () => {
      if (performance.now() - born < 120) return // montage/démontage immédiat (mode strict de React)
      const ghost = el.cloneNode(true)
      const fields = el.querySelectorAll('input, textarea')
      ghost.querySelectorAll('input, textarea').forEach((f, i) => { if (f.type !== 'file') f.value = fields[i].value; f.removeAttribute('name') })
      ghost.classList.add('closing')
      ghost.inert = true
      ghost.setAttribute('aria-hidden', 'true')
      ghost.style.pointerEvents = 'none'
      document.body.appendChild(ghost)
      const from = el.querySelector('.modal-body')
      if (from) ghost.querySelector('.modal-body').scrollTop = from.scrollTop
      setTimeout(() => ghost.remove(), EXIT_MS)
    }
  }, [ref])
}
