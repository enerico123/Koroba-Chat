import Popover from './Popover'
import './MessageMenu.css'

// Petit menu en verre : actions d'un message (ordinateur), « + » de la zone de saisie
export default function MessageMenu({ items, anchor, onClose, align = 'left', side }) {
  return (
    <Popover anchor={anchor} align={align} side={side} className="msg-menu" role="menu" onClose={onClose}>
      {items.filter(Boolean).map((item) => (
        <button key={item.label} role="menuitem" className={item.danger ? 'danger' : ''}
                onClick={() => { onClose(); item.onClick() }}>
          <span>{item.label}</span>{item.icon}
        </button>
      ))}
    </Popover>
  )
}
