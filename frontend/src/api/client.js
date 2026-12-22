import { API_BASE } from '../config'

export class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message)
    this.status = status
    this.data = data
  }
}

// Petit client HTTP : ajoute le token, parse le JSON, lève une ApiError lisible.
// onUnauthorized est appelé si le serveur répond 401 (token expiré ou invalide) → retour à l'écran de connexion.
export const createApi = ({ getToken, onUnauthorized } = {}) => {
  const request = async (method, path, { body, form, raw, signal, as = 'json' } = {}) => {
    const headers = {}
    const token = getToken?.()
    if (token) headers.Authorization = `Bearer ${token}`

    let payload
    if (raw) {
      headers['Content-Type'] = raw // corps binaire (ex: image) ; body contient le Blob
      payload = body
    } else if (form) {
      payload = form // FormData : le navigateur règle le Content-Type tout seul
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }

    let response
    try {
      response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload, signal })
    } catch (err) {
      if (err.name === 'AbortError') throw err
      throw new ApiError(0, 'Connexion impossible au serveur')
    }

    if (response.status === 401 && !path.startsWith('/auth/')) {
      onUnauthorized?.()
      throw new ApiError(401, 'Session expirée, reconnecte-toi')
    }

    if (!response.ok) {
      let data = null
      try { data = await response.json() } catch { /* réponse sans JSON */ }
      throw new ApiError(response.status, data?.error || 'Une erreur est survenue', data)
    }

    if (as === 'blob') return response.blob()
    if (response.status === 204) return null
    return response.json()
  }

  return {
    get: (path, opts) => request('GET', path, opts),
    post: (path, body, opts) => request('POST', path, { ...opts, body }),
    put: (path, body, opts) => request('PUT', path, { ...opts, body }),
    patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
    delete: (path, opts) => request('DELETE', path, opts),
    upload: (path, form, opts) => request('POST', path, { ...opts, form }),
    blob: (path, opts) => request('GET', path, { ...opts, as: 'blob' })
  }
}
