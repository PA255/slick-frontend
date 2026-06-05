import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
})

export const setAuthToken = (token) => {
  if (token) {
    client.defaults.headers.common['Authorization'] = `Bearer ${token}`
  } else {
    delete client.defaults.headers.common['Authorization']
  }
}

export const getHeaders = (isAdmin = false) => {
  let token = null
  if (isAdmin) {
    try { token = JSON.parse(localStorage.getItem('vyom_admin') || '{}')?.token } catch {}
  } else {
    const existing = client.defaults.headers.common['Authorization']
    if (existing) return { 'Authorization': existing, 'Content-Type': 'application/json' }
    token = localStorage.getItem('vyom_token')
  }
  return {
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    'Content-Type': 'application/json',
  }
}

// 401 → logout
client.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      setAuthToken(null)
      localStorage.removeItem('vyom_user')
      localStorage.removeItem('vyom_token')
      window.location.href = '/'
    }
    return Promise.reject(err)
  }
)

export default client
