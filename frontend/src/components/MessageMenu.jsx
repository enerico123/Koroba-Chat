import Popover from './Popover'
import './MessageMenu.css'

// Menu contextuel d'un message (ordinateur)
export default function MessageMenu({ items, anchor, onClose, align = 'left' }) {
  return (
    <Popover anchor={anchor} align={align} className="msg-menu" role="menu" onClose={onClose}>
      {items.filter(Boolean).map((item) => (
        <button key={item.label} role="menuitem" className={item.danger ? 'danger' : ''}
                onClick={() => { onClose(); item.onClick() }}>
          <span>{item.label}</span>{item.icon}
        </button>
      ))}
    </Popover>
  )
}
