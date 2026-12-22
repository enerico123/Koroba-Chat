// Images protégées (elles demandent la connexion) : téléchargées avec le jeton, puis gardées en mémoire.
// peek() rend l'adresse tout de suite si l'image est déjà là : pas de clignotement quand on rouvre un écran.
export const createBlobCache = () => {
  const pending = new Map() // clé → Promise<url>
  const ready = new Map()   // clé → url
  return {
    peek: (key) => ready.get(key) || null,
    load: (key, fetchBlob) => {
      if (!pending.has(key)) {
        const p = fetchBlob().then((b) => { const url = URL.createObjectURL(b); ready.set(key, url); return url })
        p.catch(() => pending.delete(key))
        pending.set(key, p)
      }
      return pending.get(key)
    }
  }
}
