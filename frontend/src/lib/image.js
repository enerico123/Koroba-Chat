// Ouvre l'image choisie, dans le bon sens (orientation EXIF)
const decode = async (file) => {
  if (!file || !file.type.startsWith('image/')) throw new Error("Ce fichier n'est pas une image")
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('Image illisible (essaie une photo JPEG ou PNG)')
  }
}

const newCanvas = (width, height) => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

// ── Recadrage de la photo de profil (voir AvatarCropper) ──
// La photo est copiée dans un canvas de taille raisonnable : fluide à manipuler, même avec une photo de 48 Mpx.
export const openForCrop = async (file, maxSide = 2048) => {
  const bitmap = await decode(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = newCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // PNG transparent → fond blanc (le JPEG n'a pas de transparence)
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas
}

// Quart de tour vers la droite
export const rotateSource = (source) => {
  const canvas = newCanvas(source.height, source.width)
  const ctx = canvas.getContext('2d')
  ctx.translate(canvas.width, 0)
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(source, 0, 0)
  return canvas
}

// Découpe le carré autour du cercle → JPEG léger (le serveur accepte 100 Ko)
export const cropToAvatar = async (source, { zoom, x, y }, size = 384) => {
  const side = Math.min(source.width, source.height) / zoom
  const canvas = newCanvas(size, size)
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, source.width / 2 - (x + 0.5) * side, source.height / 2 - (y + 0.5) * side, side, side, 0, 0, size, size)
  for (const quality of [0.88, 0.75, 0.6, 0.4]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= 95 * 1024) return blob
  }
  throw new Error('Impossible de préparer la photo')
}

// Réduit une photo choisie par l'utilisateur en JPEG carré (centré) : léger (~20 Ko), sans données EXIF/GPS.
export const photoToAvatar = async (file, size = 256) => {
  const bitmap = await decode(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff' // PNG transparent → fond blanc (le JPEG n'a pas de transparence)
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close?.()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('Impossible de préparer la photo')
  return blob
}

// Photo à envoyer dans une discussion : réduite (1600 px max), recompressée en JPEG sous ~500 Ko, sans données EXIF/GPS.
// Le serveur refuse au-delà de 600 Ko : c'est ici que se fait la vraie réduction.
export const photoToUpload = async (file, { maxSide = 1600, maxBytes = 500 * 1024 } = {}) => {
  const bitmap = await decode(file)
  const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  let side = maxSide
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
      const width = Math.max(1, Math.round(bitmap.width * scale))
      const height = Math.max(1, Math.round(bitmap.height * scale))
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bitmap, 0, 0, width, height)
      for (const quality of [0.82, 0.7, 0.58, 0.46]) {
        const blob = await toBlob(canvas, quality)
        if (blob && blob.size <= maxBytes) return { blob, width, height }
      }
      side = Math.round(side * 0.75) // toujours trop lourde : on réduit encore
    }
  } finally {
    bitmap.close?.()
  }
  throw new Error('Photo trop lourde, même réduite')
}
