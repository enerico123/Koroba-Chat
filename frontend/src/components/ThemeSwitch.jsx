import { useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { getThemePref, setThemePref } from '../lib/theme'

const OPTIONS = [
  { id: 'auto', label: 'Auto', icon: Monitor },
  { id: 'light', label: 'Clair', icon: Sun },
  { id: 'dark', label: 'Sombre', icon: Moon }
]

// Choix du thème : Auto (suit l'appareil) / Clair / Sombre
export default function ThemeSwitch() {
  const [pref, setPref] = useState(getThemePref)
  return (
    <div className="tabs" role="radiogroup" aria-label="Thème">
      {OPTIONS.map(({ id, label, icon: Icon }) => (
        <button key={id} type="button" role="radio" aria-checked={pref === id} className={pref === id ? 'active' : ''}
                onClick={() => { setPref(id); setThemePref(id) }}>
          <Icon size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />{label}
        </button>
      ))}
    </div>
  )
}
