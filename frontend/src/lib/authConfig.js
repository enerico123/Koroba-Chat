import { createApi } from '../api/client'

// Réglages publics du serveur (Google activé ? emails activés ?) : demandés une seule fois
let pending = null
export const getAuthConfig = () => {
  if (!pending) pending = createApi().get('/auth/config').catch(() => { pending = null; return {} })
  return pending
}
