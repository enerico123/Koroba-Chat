// Recherche de GIFs. Giphy impose que l'appareil l'appelle directement (jamais via notre serveur) et interdit
// de garder ses réponses en cache : on ne conserve rien une fois le sélecteur fermé.
const BASE = 'https://api.giphy.com/v1/gifs'
const PAGE = 24
const MAX_OFFSET = 480

const size = (r) => ({ width: Math.round(Number(r?.width)) || 0, height: Math.round(Number(r?.height)) || 0 })

// Garde l'utile : une vignette pour la grille, et la version envoyée (200 px sur le petit côté : nette et légère)
const shape = (g) => {
  const wide = g.images?.fixed_height
  const tall = g.images?.fixed_width
  const sent = Number(wide?.width) >= Number(wide?.height) ? wide : tall
  const url = sent?.webp || sent?.url
  const mp4 = sent?.mp4 || undefined // absente chez quelques GIFs
  const preview = { webp: tall?.webp || tall?.url, mp4: tall?.mp4 }
  const { width, height } = size(sent)
  if (!url || !preview.webp || !width || !height) return null
  return { title: g.title || 'GIF', preview, gif: { id: g.id, url, mp4, width, height } }
}

// text vide : les tendances. Renvoie { items, next } ; next = position de la page suivante, ou null à la fin.
export const searchGifs = async (apiKey, text, offset = 0, signal) => {
  const params = new URLSearchParams({ api_key: apiKey, limit: PAGE, offset, rating: 'pg-13' })
  if (text) { params.set('q', text.slice(0, 50)); params.set('lang', 'fr') }
  let res
  try {
    res = await fetch(`${BASE}/${text ? 'search' : 'trending'}?${params}`, { signal, referrerPolicy: 'no-referrer' })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new Error('Connexion impossible : vérifie ton réseau')
  }
  if (res.status === 429) throw new Error('Trop de recherches de GIFs pour le moment. Réessaie un peu plus tard.')
  if (!res.ok) throw new Error('Les GIFs sont indisponibles pour le moment')
  const { data = [], pagination } = await res.json()
  const end = offset + data.length
  const more = data.length > 0 && end < (pagination?.total_count ?? 0) && end <= MAX_OFFSET
  return { items: data.map(shape).filter(Boolean), next: more ? end : null }
}
