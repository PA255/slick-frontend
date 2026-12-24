import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'

export const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
})

// ─── Token helpers ────────────────────────────────────────────────────────────
// Called from AuthContext right after login / on page load
export const setAuthToken = (token) => {
  if (token) {
    client.defaults.headers.common['Authorization'] = `Bearer ${token}`
  } else {
    delete client.defaults.headers.common['Authorization']
  }
}

// Fresh token on every call — reads from Axios defaults first, then localStorage
const getHeaders = (isAdmin = false) => {
  let token = null
  if (isAdmin) {
    try { token = JSON.parse(localStorage.getItem('vyom_admin') || '{}')?.token } catch {}
  } else {
    // Prefer the already-set default header, fall back to localStorage
    const existing = client.defaults.headers.common['Authorization']
    if (existing) {
      return { 'Authorization': existing, 'Content-Type': 'application/json' }
    }
    token = localStorage.getItem('vyom_token')
  }
  return {
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    'Content-Type': 'application/json',
  }
}

// ─── Response interceptor: unwrap standard envelope + 401 → logout ───────────
client.interceptors.response.use(
  res => {
    // Auto-unwrap {success, message, data} envelope
    if (res.data && typeof res.data === 'object' && 'success' in res.data) {
      res.data = res.data.data
    }
    return res
  },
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

// ─── Auth (no token needed) ────────────────────────────────────────────────────
export const sendOtp   = (email)      => client.post('/auth/send-otp',   { email }, { headers: { 'Content-Type': 'application/json' } })
export const verifyOtp = (email, otp) => client.post('/auth/verify-otp', { email, otp }, { headers: { 'Content-Type': 'application/json' } })

// ─── Users ────────────────────────────────────────────────────────────────────
export const getUsers   = ()         => client.get('/users',        { headers: getHeaders() })
export const createUser = (data)     => client.post('/users', data, { headers: getHeaders() })
export const updateUser = (id, data) => client.put(`/users/${id}`, data, { headers: getHeaders() })
export const deleteUser = (id)       => client.delete(`/users/${id}`, { headers: getHeaders() })

// ─── Dashboard ────────────────────────────────────────────────────────────────
export const getDashboardStats    = () => client.get('/dashboard/stats',    { headers: getHeaders() })
export const getDashboardActivity = () => client.get('/dashboard/activity', { headers: getHeaders() })

// ─── Attendance ───────────────────────────────────────────────────────────────
export const getAttendance = (d = 'today') => client.get('/attendance',         { params: { date: d }, headers: getHeaders() })
export const checkIn       = (uid, loc)    => client.post('/attendance/checkin',  { user_id: uid, location: loc }, { headers: getHeaders() })
export const checkOut      = (uid)         => client.post('/attendance/checkout', { user_id: uid },                { headers: getHeaders() })

// ─── Leave ────────────────────────────────────────────────────────────────────
export const getLeave        = (status) => client.get('/leave',                   { params: status ? { status } : {}, headers: getHeaders() })
export const createLeave     = (data)   => client.post('/leave',            data, { headers: getHeaders() })
export const approveLeave    = (id)     => client.put(`/leave/${id}/approve`,  {}, { headers: getHeaders() })
export const rejectLeave     = (id)     => client.put(`/leave/${id}/reject`,   {}, { headers: getHeaders() })
export const getLeaveBalance = (uid)    => client.get(`/leave/balance/${uid}`,    { headers: getHeaders() })

// ─── Time Tracking ────────────────────────────────────────────────────────────
export const getTimeTracking = () => client.get('/time-tracking', { headers: getHeaders() })

// ─── Subscription ─────────────────────────────────────────────────────────────
export const getSubscription = () => client.get('/subscription', { headers: getHeaders() })
export const getInvoices     = () => client.get('/invoices',     { headers: getHeaders() })

// ─── Profile ──────────────────────────────────────────────────────────────────
export const getProfile   = (uid) => client.get(`/profile/${uid}`,   { headers: getHeaders() })
export const getDocuments = (uid) => client.get(`/documents/${uid}`, { headers: getHeaders() })

// ─── Admin Auth (no token) ────────────────────────────────────────────────────
export const adminSendOtp   = (email)      => client.post('/admin/send-otp',   { email },       { headers: { 'Content-Type': 'application/json' } })
export const adminVerifyOtp = (email, otp) => client.post('/admin/verify-otp', { email, otp }, { headers: { 'Content-Type': 'application/json' } })

// ─── Admin Organizations ──────────────────────────────────────────────────────
export const getOrganizations = ()     => client.get('/admin/organizations',           { headers: getHeaders(true) })
export const addOrganization  = (data) => client.post('/admin/organizations',   data, { headers: getHeaders(true) })
export const activateOrg      = (id)   => client.put(`/admin/organizations/${id}/activate`,   {}, { headers: getHeaders(true) })
export const deactivateOrg    = (id)   => client.put(`/admin/organizations/${id}/deactivate`, {}, { headers: getHeaders(true) })
export const deleteOrg        = (id)   => client.delete(`/admin/organizations/${id}`,         { headers: getHeaders(true) })

// ─── Admin Stats ──────────────────────────────────────────────────────────────
export const getAdminStats       = () => client.get('/admin/stats',        { headers: getHeaders(true) })
export const getAdminRevenue     = () => client.get('/admin/revenue',      { headers: getHeaders(true) })
export const getAdminActiveUsers = () => client.get('/admin/active-users', { headers: getHeaders(true) })

export default client
