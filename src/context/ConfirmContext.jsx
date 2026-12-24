import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

/* In-app replacement for window.confirm():
     const confirm = useConfirm()
     if (!(await confirm({ title, message, confirmLabel: 'Delete', danger: true }))) return
*/
const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const resolver = useRef(null)
  const confirmBtn = useRef(null)

  const confirm = useCallback(opts => new Promise(resolve => {
    resolver.current = resolve
    setDialog(typeof opts === 'string' ? { message: opts } : opts)
  }), [])

  const close = useCallback(result => {
    resolver.current?.(result)
    resolver.current = null
    setDialog(null)
  }, [])

  useEffect(() => {
    if (!dialog) return
    const prevFocus = document.activeElement
    confirmBtn.current?.focus()
    const onKey = e => { if (e.key === 'Escape') close(false) }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      prevFocus?.focus?.()
    }
  }, [dialog, close])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div className="modal-overlay confirm-overlay" onClick={() => close(false)}>
          <div
            className="modal confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby="confirm-message"
            onClick={e => e.stopPropagation()}
          >
            <div className={`confirm-icon${dialog.danger ? ' confirm-icon--danger' : ''}`} aria-hidden="true">
              <span className="material-icons">{dialog.danger ? 'warning' : 'help_outline'}</span>
            </div>
            <h2 id="confirm-title" className="confirm-title">{dialog.title || 'Are you sure?'}</h2>
            {dialog.message && <p id="confirm-message" className="confirm-message">{dialog.message}</p>}
            <div className="confirm-actions">
              <button type="button" className="btn btn-secondary" onClick={() => close(false)}>
                {dialog.cancelLabel || 'Cancel'}
              </button>
              <button
                ref={confirmBtn}
                type="button"
                className={`btn ${dialog.danger ? 'btn-danger' : 'btn-primary'}`}
                onClick={() => close(true)}
              >
                {dialog.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider')
  return ctx
}
