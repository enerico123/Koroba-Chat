// Chargé uniquement par les tests (node --require) : remplace la vérification en ligne des jetons Google
// par la lecture d'un faux jeton "fake:<json>", en gardant le contrôle de l'audience et de l'expiration.
const { OAuth2Client } = require('google-auth-library')

OAuth2Client.prototype.verifyIdToken = async function ({ idToken, audience }) {
  if (!idToken.startsWith('fake:')) throw new Error('Wrong number of segments in token')
  const payload = JSON.parse(idToken.slice(5))
  if (payload.aud !== audience) throw new Error('Wrong recipient, payload audience != requiredAudience')
  if (payload.exp && payload.exp < Date.now() / 1000) throw new Error('Token used too late')
  return { getPayload: () => payload }
}
