import { useCallback, useEffect, useState } from 'react'
import { isIOS, isStandalone } from '../lib/push'

const SNOOZE_KEY = 'koroba.install.snooze'
const SNOOZE_DAYS = 14

const snoozed = () => {
  const until = Number(localStorage.getItem(SNOOZE_KEY) || 0)
  return until > Date.now()
}

// Proposition d'installer l'appli sur l'écran d'accueil.
//  - Chrome / Edge / Android : le navigateur fournit un événement (beforeinstallprompt) → un clic suffit.
//  - iPhone / iPad (Safari, Chrome…) : Apple n'autorise aucun bouton automatique → on affiche les étapes.
// kind : 'native' | 'ios' | null (rien à proposer : déjà installée, ou pas possible)
export const useInstallPrompt = () => {
  const [deferred, setDeferred] = useState(null)
  const [installed, setInstalled] = useState(isStandalone)
  const [hidden, setHidden] = useState(snoozed)

  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setDeferred(e) }
    const onInstalled = () => { setInstalled(true); setDeferred(null) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = useCallback(async () => {
    if (!deferred) return
    deferred.prompt()
    await deferred.userChoice.catch(() => {})
    setDeferred(null) // l'événement ne peut servir qu'une fois
  }, [deferred])

  const dismiss = useCallback(() => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 864e5))
    setHidden(true)
  }, [])

  let kind = null
  if (!installed && !hidden) kind = deferred ? 'native' : isIOS() ? 'ios' : null
  return { kind, install, dismiss }
}
