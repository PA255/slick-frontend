import React, { createContext, useContext, useState, useCallback, useRef, useEffect, useMemo } from 'react'
import { registerToastCallback } from '../lib/axios'

const ToastContext = createContext(null)

const ICONS = {
  success: 'check_circle',
  error:   'error',
  warning: 'warning',
  info:    'info',
}

let _nextId = 0

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const timers = useRef({})
  const recent = useRef(new Map())

  const dismiss = useCallback((id) => {
    clearTimeout(timers.current[id])
    delete timers.current[id]
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const push = useCallback((type, message, duration = type === 'error' ? 6000 : 3500) => {
    // Same message twice within 2s (e.g. global API toast + a screen's own) shows once
    const key = `${type}:${message}`
    const now = Date.now()
    if (now - (recent.current.get(key) || 0) < 2000) return null
    recent.current.set(key, now)

    const id = ++_nextId
    setToasts(prev => {
      const next = [...prev, { id, type, message }]
      next.slice(0, -4).forEach(t => clearTimeout(timers.current[t.id]))
      return next.slice(-4)
    })
    timers.current[id] = setTimeout(() => dismiss(id), duration)
    return id
  }, [dismiss])

  const toast = useMemo(() => ({
    success: (msg, d) => push('success', msg, d),
    error:   (msg, d) => push('error',   msg, d),
    warning: (msg, d) => push('warning', msg, d),
    info:    (msg, d) => push('info',    msg, d),
  }), [push])

  useEffect(() => {
    registerToastCallback((type, msg) => push(type, msg))
    return () => {
      registerToastCallback(null)
      Object.values(timers.current).forEach(clearTimeout)
    }
  }, [push])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-relevant="additions">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast--${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <span className="material-icons toast-icon" aria-hidden="true">{ICONS[t.type]}</span>
            <span className="toast-text">{t.message}</span>
            <button className="toast-close" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
              <span className="material-icons" aria-hidden="true">close</span>
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
