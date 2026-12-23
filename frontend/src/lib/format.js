// Dates : le serveur renvoie "YYYY-MM-DD HH:MM:SS" en UTC (sans fuseau) → on le convertit à l'heure locale.
export const parseServerDate = (value) => {
  if (!value) return null
  if (value instanceof Date) return value
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : value.replace(' ', 'T') + 'Z'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000)

export const isSameDay = (a, b) => daysBetween(a, b) === 0

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

// "14:05"
// Durée d'un vocal : 72000 → « 1:12 »
export const formatDuration = (ms) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const formatHour = (d) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

// Séparateur de jour dans la conversation : "Aujourd'hui", "Hier", "Mardi", "12 déc.", "12 déc. 2025"
export const formatDayLabel = (d, now = new Date()) => {
  const diff = daysBetween(d, now)
  if (diff === 0) return "Aujourd'hui"
  if (diff === 1) return 'Hier'
  if (diff > 1 && diff < 7) return cap(d.toLocaleDateString('fr-FR', { weekday: 'long' }))
  const opts = { day: 'numeric', month: 'short' }
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString('fr-FR', opts)
}

// Heure dans la liste des conversations : "14:05", "Hier", "lun.", "12/12/25"
export const formatListTime = (value, now = new Date()) => {
  const d = parseServerDate(value)
  if (!d) return ''
  const diff = daysBetween(d, now)
  if (diff === 0) return formatHour(d)
  if (diff === 1) return 'Hier'
  if (diff > 1 && diff < 7) return d.toLocaleDateString('fr-FR', { weekday: 'short' })
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

// "vu à l'instant", "vu il y a 5 min", "vu il y a 3 h", "vu hier à 14:05", "vu le 12/12", "hors ligne"
export const formatLastSeen = (value, now = new Date()) => {
  const d = parseServerDate(value)
  if (!d) return 'hors ligne'
  const minutes = Math.floor((now - d) / 60000)
  if (minutes < 1) return "vu à l'instant"
  if (minutes < 60) return `vu il y a ${minutes} min`
  const diff = daysBetween(d, now)
  if (diff === 0) return `vu il y a ${Math.floor(minutes / 60)} h`
  if (diff === 1) return `vu hier à ${formatHour(d)}`
  return `vu le ${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })}`
}
