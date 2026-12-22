import { useEffect, useState } from 'react'
import Modal from './Modal'
import { useApp } from '../state/AppContext'
import { disablePush, enablePush, getPushState } from '../lib/push'
import { playDing, setSoundEnabled, soundEnabled } from '../lib/alerts'

const HELP = {
  unsupported: "Ce navigateur ne gère pas les notifications. Essaie Chrome, Edge, Firefox ou Safari récent.",
  'needs-install': "Sur iPhone, les notifications ne marchent que si l'appli est installée : dans Safari, touche Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite Koroba-Chat depuis son icône et reviens ici.",
  denied: "Les notifications sont bloquées pour Koroba-Chat. Réactive-les dans les réglages de ton téléphone ou de ton navigateur (iPhone : Réglages → Notifications → Koroba-Chat), puis reviens ici."
}

export default function NotificationsModal({ onClose }) {
  const { api } = useApp()
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [sound, setSound] = useState(soundEnabled)
  const [tested, setTested] = useState(false)

  useEffect(() => { getPushState().then(setState) }, [])

  const toggle = async () => {
    setBusy(true)
    setError(null)
    try {
      if (state === 'on') await disablePush(api)
      else await enablePush(api)
    } catch (err) {
      setError(err.message)
    }
    setState(await getPushState())
    setBusy(false)
  }

  const test = async () => {
    setTested(false)
    try { await api.post('/push/test', {}); setTested(true) } catch (err) { setError(err.message) }
  }

  return (
    <Modal title="Notifications" onClose={onClose}>
      <div className="card">
      <div className="settings-row">
        <div>
          <strong>Notifications sur cet appareil</strong>
          <p className="muted small">Reçois un message même quand l'appli est fermée.</p>
        </div>
        {(state === 'on' || state === 'off') && (
          <button className={`switch ${state === 'on' ? 'on' : ''}`} role="switch" aria-checked={state === 'on'}
                  onClick={toggle} disabled={busy} aria-label="Notifications sur cet appareil"><span /></button>
        )}
      </div>
      {HELP[state] && <p className="settings-help">{HELP[state]}</p>}
      {state === 'on' && (
        <div className="modal-row">
          <button className="btn btn-ghost" onClick={test}>Envoyer une notification de test</button>
          {tested && <span className="muted small">Envoyée, patiente quelques secondes.</span>}
        </div>
      )}

      <div className="settings-row">
        <div>
          <strong>Son à l'arrivée d'un message</strong>
          <p className="muted small">Quand l'appli est ouverte.</p>
        </div>
        <button className={`switch ${sound ? 'on' : ''}`} role="switch" aria-checked={sound} aria-label="Son"
                onClick={() => { const v = !sound; setSound(v); setSoundEnabled(v); if (v) playDing() }}><span /></button>
      </div>
      </div>
      {error && <p className="error-text">{error}</p>}
    </Modal>
  )
}
