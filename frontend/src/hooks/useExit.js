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
      // Une vidéo copiée serait vide : on la remplace par l'image affichée à cet instant
      const videos = el.querySelectorAll('video')
      ghost.querySelectorAll('video').forEach((v, i) => {
        const canvas = document.createElement('canvas')
        canvas.dataset.still = ''
        canvas.width = videos[i].videoWidth
        canvas.height = videos[i].videoHeight
        try { canvas.getContext('2d').drawImage(videos[i], 0, 0) } catch { /* pas encore chargée */ }
        v.replaceWith(canvas)
      })
      // Un canvas copié perd aussi son contenu
      const drawn = [...el.querySelectorAll('canvas')]
      ghost.querySelectorAll('canvas:not([data-still])').forEach((c, i) => { if (drawn[i].width) c.getContext('2d').drawImage(drawn[i], 0, 0) })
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
