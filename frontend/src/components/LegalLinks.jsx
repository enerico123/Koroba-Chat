import { API_BASE } from '../config'

// Pages publiques servies par le backend (adresse complète dans l'appli native)
export default function LegalLinks() {
  return (
    <p className="legal-links">
      <a href={`${API_BASE}/legal/confidentialite`} target="_blank" rel="noopener noreferrer">Confidentialité</a>
      {' · '}
      <a href={`${API_BASE}/legal/support`} target="_blank" rel="noopener noreferrer">Support</a>
    </p>
  )
}
