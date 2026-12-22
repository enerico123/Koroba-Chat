// Session conservée dans le localStorage (mêmes clés qu'avant : les sessions existantes restent valides).
export const readSession = () => {
  const token = localStorage.getItem('token')
  const userId = localStorage.getItem('userId')
  return token && userId ? { token, userId: Number(userId) } : null
}

export const saveSession = (token, userId) => {
  localStorage.setItem('token', token)
  localStorage.setItem('userId', String(userId))
}

export const clearSession = () => {
  localStorage.removeItem('token')
  localStorage.removeItem('userId')
}

// Retour de Google en mode « redirection » : #google=<jeton>.<id> (ou ?google_error=…). Lu une fois puis effacé de l'adresse.
export const consumeGoogleReturn = () => {
  const params = new URLSearchParams(window.location.search)
  const error = params.get('google_error')
  const m = /^#google=(.+)\.(\d+)$/.exec(window.location.hash)
  if (!m && !error) return null
  window.history.replaceState(null, '', window.location.pathname)
  if (error) return { error: error === 'csrf' ? 'Connexion Google interrompue, réessaie' : error }
  return { token: decodeURIComponent(m[1]), userId: Number(m[2]) }
}

// Lien reçu par mail : ?reset=<jeton> (mot de passe oublié) ou ?verify=<jeton> (confirmation d'email). Lu une fois puis effacé de l'adresse.
export const consumeEmailLink = () => {
  // Les mails utilisent ?reset=… / ?verify=… (certaines messageries mobiles perdent le # en redirigeant le lien) ;
  // l'ancien format #reset=… reste accepté pour les mails déjà envoyés.
  const re = /^(reset|verify)=([A-Za-z0-9_-]{20,100})$/
  const query = new URLSearchParams(window.location.search)
  for (const kind of ['reset', 'verify']) {
    const found = query.has(kind) ? re.exec(`${kind}=${query.get(kind)}`) : null
    if (found) { window.history.replaceState(null, '', window.location.pathname); return { kind: found[1], token: found[2] } }
  }
  const m = re.exec(window.location.hash.slice(1))
  if (!m) return null
  window.history.replaceState(null, '', window.location.pathname)
  return { kind: m[1], token: m[2] }
}
