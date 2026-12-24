import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { setAuthToken } from '../lib/axios'
import { getPermissions } from '../features/auth/api'

const AUTH_VERSION = 'v4'
const AuthContext  = createContext(null)

export function AuthProvider({ children }) {
  const [user,            setUser]            = useState(null)
  const [token,           setToken]           = useState(null)
  const [permissions,     setPermissions]     = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loading,         setLoading]         = useState(true)

  // Fetch permissions from the dedicated API (token must already be set on axios)
  const fetchPermissions = useCallback(async () => {
    try {
      const res = await getPermissions()
      setPermissions(res.data || null)
    } catch {
      setPermissions(null)
    }
  }, [])

  useEffect(() => {
    const storedVersion = localStorage.getItem('vyom_auth_version')
    if (storedVersion !== AUTH_VERSION) {
      localStorage.removeItem('vyom_user')
      localStorage.removeItem('vyom_token')
      localStorage.setItem('vyom_auth_version', AUTH_VERSION)
      setLoading(false)
      return
    }

    try {
      const storedUser  = localStorage.getItem('vyom_user')
      const storedToken = localStorage.getItem('vyom_token')

      if (storedUser && storedToken) {
        setAuthToken(storedToken)
        setUser(JSON.parse(storedUser))
        setToken(storedToken)
        setIsAuthenticated(true)
        // Refresh permissions from server on every app load
        fetchPermissions().finally(() => setLoading(false))
      } else {
        localStorage.removeItem('vyom_user')
        localStorage.removeItem('vyom_token')
        setLoading(false)
      }
    } catch {
      localStorage.removeItem('vyom_user')
      localStorage.removeItem('vyom_token')
      setLoading(false)
    }
  }, [fetchPermissions])

  const login = async (userData, accessToken) => {
    // Set token on axios FIRST so getPermissions() is authenticated
    setAuthToken(accessToken)
    setUser(userData)
    setToken(accessToken)
    setIsAuthenticated(true)
    localStorage.setItem('vyom_auth_version', AUTH_VERSION)
    localStorage.setItem('vyom_user',  JSON.stringify(userData))
    localStorage.setItem('vyom_token', accessToken)

    // Fetch permissions from dedicated API
    await fetchPermissions()
  }

  const logout = () => {
    setAuthToken(null)
    setUser(null)
    setToken(null)
    setPermissions(null)
    setIsAuthenticated(false)
    localStorage.removeItem('vyom_user')
    localStorage.removeItem('vyom_token')
  }

  const updateUser = (patch) => {
    setUser(prev => {
      const next = { ...prev, ...patch }
      localStorage.setItem('vyom_user', JSON.stringify(next))
      return next
    })
  }

  return (
    <AuthContext.Provider value={{ user, token, permissions, isAuthenticated, loading, login, logout, refreshPermissions: fetchPermissions, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
