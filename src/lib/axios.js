import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
})

// Registered by ToastProvider on mount so the interceptor can show toasts outside React
let _toastCallback = null
export function registerToastCallback(fn) { _toastCallback = fn }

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

export function friendlyError(err, fallback = 'Something went wrong. Please try again.') {
  if (!err?.response) {
    return err?.code === 'ECONNABORTED'
      ? 'The server took too long to respond. Please try again.'
      : "Can't reach Slick right now. Check your connection and try again."
  }
  const d = err.response.data
  const msg = d?.message || (typeof d?.detail === 'string' ? d.detail : null)
  return msg || fallback
}

// Unwrap standard envelope {success, message, data} + 401 → logout
client.interceptors.response.use(
  res => {
    // { raw: true } keeps the full envelope (for responses with siblings like has_more)
    if (!res.config?.raw && res.data && typeof res.data === 'object' && 'success' in res.data) {
      res.data = res.data.data
    }
    return res
  },
  err => {
    const url = err.config?.url || ''
    // A 401 from a sign-in endpoint means "wrong code", not "session expired"
    if (/\/(auth|admin)\/(send-otp|verify-otp|login|password\/)/.test(url)) {
      if (!err.config?.silent) _toastCallback?.('error', friendlyError(err))
      return Promise.reject(err)
    }
    const status = err.response?.status
    const isAdminCall = !!localStorage.getItem('vyom_admin') && window.location.pathname.startsWith('/admin')
    if (status === 401 && isAdminCall) {
      // Expired platform-admin session: back to the admin sign-in, not the employee one
      localStorage.removeItem('vyom_admin')
      if (window.location.pathname !== '/admin') window.location.href = '/admin'
    } else if (status === 401) {
      setAuthToken(null)
      localStorage.removeItem('vyom_user')
      localStorage.removeItem('vyom_token')
      if (window.location.pathname !== '/') window.location.href = '/'
    } else if (!err.config?.silent) {
      // Screens that render their own inline error pass { silent: true } to avoid a duplicate toast
      _toastCallback?.('error', friendlyError(err))
    }
    return Promise.reject(err)
  }
)

export default client
