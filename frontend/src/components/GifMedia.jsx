import { useEffect, useRef, useState } from 'react'

// Devient vrai si l'appareil refuse la lecture automatique (mode économie d'énergie de l'iPhone) : on passe aux images animées
let videoBlocked = false

// GIF animé : une vidéo muette en boucle (bien plus légère, et iOS peut figer les images animées), sinon l'image WebP.
// La vidéo n'existe que lorsqu'elle est à l'écran ou presque : les téléphones en limitent le nombre.
export default function GifMedia({ mp4, webp, alt = '', onLoad, onError }) {
  const box = useRef(null)
  const video = useRef(null)
  const [visible, setVisible] = useState(false)
  const [useImage, setUseImage] = useState(!mp4 || videoBlocked)

  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '150px' })
    observer.observe(box.current)
    return () => observer.disconnect()
  }, [])

  const playing = visible && !useImage
  useEffect(() => {
    const v = video.current
    if (!playing || !v) return
    v.muted = true // indispensable avant play() : sans ça, la lecture automatique est refusée
    const play = () => {
      if (document.visibilityState !== 'visible') return
      v.play().catch((err) => { if (err.name === 'NotAllowedError') { videoBlocked = true; setUseImage(true) } })
    }
    play()
    document.addEventListener('visibilitychange', play) // iOS met les vidéos en pause quand on quitte l'appli
    return () => document.removeEventListener('visibilitychange', play)
  }, [playing])

  return (
    <span className="gif-media" ref={box}>
      {useImage
        ? <img src={webp} alt={alt} loading="lazy" draggable={false} referrerPolicy="no-referrer" onLoad={onLoad} onError={onError} />
        : visible && <video ref={video} src={mp4} muted loop playsInline disablePictureInPicture disableRemotePlayback preload="auto" aria-label={alt || undefined}
                            onLoadedData={onLoad} onError={() => setUseImage(true)} />}
    </span>
  )
}
