// Réduit une photo choisie par l'utilisateur en JPEG carré (centré) : léger (~20 Ko), sans données EXIF/GPS.
export const photoToAvatar = async (file, size = 256) => {
  if (!file || !file.type.startsWith('image/')) throw new Error("Ce fichier n'est pas une image")
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error("Image illisible (essaie une photo JPEG ou PNG)")
  }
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
