import { useState } from 'react'
import { Download, Share, SquarePlus, X } from 'lucide-react'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { useIsTouch } from '../hooks/useMediaQuery'
import Modal from './Modal'
import './InstallBanner.css'

// Bandeau "Ajouter à l'écran d'accueil" (téléphones et tablettes uniquement)
export default function InstallBanner() {
  const touch = useIsTouch()
  const { kind, install, dismiss } = useInstallPrompt()
  const [guide, setGuide] = useState(false)

  if (!touch || !kind) return null

  return (
    <>
      <div className="install-banner">
        <img src="/icon-192.png" alt="" width="40" height="40" />
        <div className="install-text">
          <strong>Installer Koroba-Chat</strong>
          <span>Pour la lancer comme une vraie appli{kind === 'ios' ? ' et recevoir les notifications' : ''}.</span>
        </div>
        <button className="btn btn-primary" onClick={kind === 'native' ? install : () => setGuide(true)}>
          <Download size={16} /> Installer
        </button>
        <button className="icon-btn" onClick={dismiss} aria-label="Plus tard" title="Plus tard"><X size={18} /></button>
      </div>

      {guide && (
        <Modal title="Ajouter à l'écran d'accueil" onClose={() => setGuide(false)}>
          <ol className="install-steps">
            <li><span className="step-icon"><Share size={20} /></span>
              <span>Touche le bouton <strong>Partager</strong> du navigateur (le carré avec une flèche, en bas ou en haut de l'écran).</span></li>
            <li><span className="step-icon"><SquarePlus size={20} /></span>
              <span>Choisis <strong>« Sur l'écran d'accueil »</strong> (parfois sous « Plus »).</span></li>
            <li><span className="step-icon">✓</span>
              <span>Touche <strong>Ajouter</strong>, puis ouvre Koroba-Chat depuis sa nouvelle icône.</span></li>
          </ol>
          <p className="muted small">Les notifications ne fonctionnent que dans l'appli ouverte depuis cette icône.</p>
          <div className="modal-row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn-primary" onClick={() => setGuide(false)}>Compris</button>
          </div>
        </Modal>
      )}
    </>
  )
}
