import React from 'react'

export default function CommandBar({ actions = [], filters = null }) {
  return (
    <div className="cmd-bar">
      {actions.map((action, i) => (
        <React.Fragment key={i}>
          {action.separator
            ? <div className="cmd-separator" />
            : (
              <button
                className={`cmd-btn${action.primary ? ' primary' : ''}`}
                onClick={action.onClick}
                disabled={action.disabled}
              >
                {action.icon && <span className="material-icons">{action.icon}</span>}
                {action.label}
              </button>
            )
          }
        </React.Fragment>
      ))}
      {filters && <div style={{ marginLeft: 'auto' }}>{filters}</div>}
    </div>
  )
}
