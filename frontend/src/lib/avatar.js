// Couleur stable à partir du pseudo, et initiales : avatar par défaut sans image.
export const avatarColor = (name = '') => {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return `hsl(${hash % 360} 55% 45%)`
}

export const initials = (name = '?') => {
  const clean = name.trim()
  if (!clean) return '?'
  const parts = clean.split(/[\s._-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : clean.slice(0, 2)
  return letters.toUpperCase()
}
