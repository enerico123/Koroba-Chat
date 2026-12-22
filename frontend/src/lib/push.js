// Notifications push côté navigateur : état, abonnement, désabonnement.

const urlBase64ToUint8Array = (base64) => {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

// L'appli est-elle lancée depuis l'écran d'accueil ? (obligatoire sur iPhone pour les notifications)
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true

export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

// 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on'
export const getPushState = async () => {
  if (!pushSupported()) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

// À appeler depuis un clic (iOS refuse de demander la permission autrement)
export const enablePush = async (api) => {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error("Notifications refusées dans les réglages de l'appareil")

  const reg = await navigator.serviceWorker.ready
  const { publicKey } = await api.get('/push/key')
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) })
  }
  await api.post('/push/subscribe', sub.toJSON())
}

export const disablePush = async (api) => {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
  await sub.unsubscribe()
}

// Après une déconnexion : cet appareil ne doit plus recevoir les messages de l'ancien compte
export const detachPush = async (api) => {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (sub) await api.post('/push/unsubscribe', { endpoint: sub.endpoint })
  } catch { /* hors ligne : tant pis */ }
}

// Réabonne en silence si la permission est déjà accordée (l'abonnement peut avoir changé côté navigateur)
export const refreshPush = async (api) => {
  try {
    if (!pushSupported() || Notification.permission !== 'granted') return
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    if (sub) await api.post('/push/subscribe', sub.toJSON())
  } catch { /* sans importance */ }
}
