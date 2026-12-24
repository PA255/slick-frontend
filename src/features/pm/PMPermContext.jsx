import React, { createContext, useContext, useEffect, useState } from 'react'
import { pmMyPermissions } from './api'

const PMPermContext = createContext({
  permissions: '',
  roleName: null,
  isAdmin: false,
  loading: true,
  can: () => false,
  reload: () => {},
})

export function PMPermProvider({ children }) {
  const [state, setState] = useState({ permissions: '', roleName: null, isAdmin: false, loading: true })

  const load = () => {
    pmMyPermissions()
      .then(r => {
        const d = r.data || {}
        setState({ permissions: d.permissions || '', roleName: d.role_name || null, isAdmin: !!d.is_admin, loading: false })
      })
      .catch(() => setState({ permissions: '', roleName: null, isAdmin: false, loading: false }))
  }

  useEffect(() => { load() }, [])

  // can('projects', 'create') or can('projects') for any action
  const can = (module, action) => {
    if (state.isAdmin) return true
    if (!state.permissions) return false
    if (state.permissions === '*') return true
    const parts = state.permissions.split(',').map(p => p.trim()).filter(Boolean)
    if (!action) return parts.some(p => p.startsWith(module + ':'))
    return parts.includes(`${module}:${action}`)
  }

  return (
    <PMPermContext.Provider value={{ ...state, can, reload: load }}>
      {children}
    </PMPermContext.Provider>
  )
}

export function usePMPerm() { return useContext(PMPermContext) }
