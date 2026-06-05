import React, { createContext, useContext, useState, useEffect } from 'react'
import { setAuthToken } from '../lib/axios'

const AUTH_VERSION = 'v2'
const AuthContext  = createContext(null)

export function AuthProvider({ children }) {
  const [user,            setUser]            = useState(null)
  const [token,           setToken]           = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [loading,         setLoading]         = useState(true)

  useEffect(() => {
    // Clear stale sessions from before JWT was added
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
        // Restore the Axios default header immediately so any request made
        // before the component re-renders already has the token.
        setAuthToken(storedToken)
        setUser(JSON.parse(storedUser))
        setToken(storedToken)
        setIsAuthenticated(true)
      } else {
        localStorage.removeItem('vyom_user')
        localStorage.removeItem('vyom_token')
      }
    } catch {
      localStorage.removeItem('vyom_user')
      localStorage.removeItem('vyom_token')
    }
    setLoading(false)
  }, [])

  const login = (userData, accessToken) => {
    // Set Axios default header FIRST so subsequent requests are authenticated
    setAuthToken(accessToken)

    setUser(userData)
    setToken(accessToken)
    setIsAuthenticated(true)
    localStorage.setItem('vyom_auth_version', AUTH_VERSION)
    localStorage.setItem('vyom_user',  JSON.stringify(userData))
    localStorage.setItem('vyom_token', accessToken)
  }

  const logout = () => {
    setAuthToken(null)   // Clear Axios default header
    setUser(null)
    setToken(null)
    setIsAuthenticated(false)
    localStorage.removeItem('vyom_user')
    localStorage.removeItem('vyom_token')
  }

  return (
    <AuthContext.Provider value={{ user, token, isAuthenticated, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
